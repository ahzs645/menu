// ============================================================
// NH Menu Generator — Generate Phase (TypeScript port)
// ============================================================

import type {
  Items, Pools, Slots, CompatibilityRule, CycleEvents,
  DataBundle, Grid, DayMeta, GeneratorLogs,
} from './types';

// ============================================================
// Seeded RNG (Mulberry32)
// ============================================================

class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed;
  }

  next(): number {
    this.state |= 0;
    this.state = (this.state + 0x6D2B79F5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  shuffle<T>(arr: T[]): void {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }

  sample<T>(arr: T[], n: number): T[] {
    const copy = [...arr];
    this.shuffle(copy);
    return copy.slice(0, n);
  }
}

// ============================================================
// Queue System
// ============================================================

class QueueState {
  slotName: string;
  repeatGap: number;
  items: Items;
  rng: SeededRNG;
  passNumber: number;
  lastUsedDay: Record<string, number | null>;
  useCount: Record<string, number>;
  allItems: string[];
  remaining: string[];

  constructor(itemIds: string[], slotName: string, repeatGap: number, items: Items, rng: SeededRNG) {
    this.slotName = slotName;
    this.repeatGap = repeatGap;
    this.items = items;
    this.rng = rng;
    this.passNumber = 1;

    this.lastUsedDay = {};
    this.useCount = {};
    this.allItems = [...itemIds];

    for (const id of itemIds) {
      this.lastUsedDay[id] = null;
      this.useCount[id] = 0;
    }

    this.remaining = [...this.allItems];
    this.rng.shuffle(this.remaining);
  }

  private atCycleLimit(itemId: string): boolean {
    const cap = this.items[itemId]?.max_per_cycle;
    if (cap == null) return false;
    return (this.useCount[itemId] || 0) >= cap;
  }

  private reshuffle(currentDay: number): void {
    this.passNumber++;
    const eligible = this.allItems.filter(id => !this.atCycleLimit(id));

    if (this.repeatGap > 0) {
      const ready: string[] = [];
      const held: string[] = [];
      for (const id of eligible) {
        const lastDay = this.lastUsedDay[id];
        if (lastDay == null || (currentDay - lastDay) >= this.repeatGap) {
          ready.push(id);
        } else {
          held.push(id);
        }
      }
      this.rng.shuffle(ready);
      this.rng.shuffle(held);
      this.remaining = [...ready, ...held];
    } else {
      this.remaining = [...eligible];
      this.rng.shuffle(this.remaining);
    }
  }

  peekAll(): string[] {
    return [...this.remaining];
  }

  consume(itemId: string, currentDay: number): void {
    const idx = this.remaining.indexOf(itemId);
    if (idx >= 0) this.remaining.splice(idx, 1);
    this.lastUsedDay[itemId] = currentDay;
    this.useCount[itemId] = (this.useCount[itemId] || 0) + 1;
    if (this.remaining.length === 0) this.reshuffle(currentDay);
  }
}

// ============================================================
// Build queues
// ============================================================

function buildQueues(pools: Pools, slots: Slots, rng: SeededRNG, items: Items): Record<string, Record<string, Record<string, QueueState>>> {
  const queues: Record<string, Record<string, Record<string, QueueState>>> = {};
  for (const stream in pools) {
    queues[stream] = {};
    for (const slot in pools[stream]) {
      queues[stream][slot] = {};
      const gap = slots[slot]?.days_before_repeat ?? 0;
      for (const role in pools[stream][slot]) {
        queues[stream][slot][role] = new QueueState(
          pools[stream][slot][role], slot, gap, items, rng
        );
      }
    }
  }
  return queues;
}

// ============================================================
// Compatibility
// ============================================================

const FORBID_RELATIONS = new Set([
  'forbids', 'forbids_entree_sauce_type', 'requires_starch_not', 'forbids_same_subtype',
]);

function matches(itemId: string, item: Record<string, unknown>, checkType: string, checkValues: string[]): boolean {
  if (checkType === 'item') return checkValues.includes(itemId);
  if (checkType === 'food_subtype') return checkValues.includes(String(item.food_subtype ?? ''));
  if (checkType === 'protein_primary') return checkValues.includes(String(item.protein_primary ?? ''));
  if (checkType === 'sauce_type') return checkValues.includes(String(item.sauce_type ?? ''));
  return false;
}

function isCompatible(
  candidateId: string,
  mealContext: Record<string, string | null>,
  rules: CompatibilityRule[],
  items: Items
): boolean {
  const candidate = items[candidateId];
  if (!candidate) return false;

  for (const rule of rules) {
    if (!FORBID_RELATIONS.has(rule.relation)) continue;

    const placedItems = Object.values(mealContext)
      .filter((pid): pid is string => pid != null)
      .map(pid => [pid, items[pid]] as const)
      .filter(([, item]) => item != null);

    for (const [placedId, placedItem] of placedItems) {
      if (matches(placedId, placedItem, rule.if_type, rule.if_value)) {
        if (matches(candidateId, candidate, rule.then_type, rule.then_value)) {
          return false;
        }
      }
    }

    if (matches(candidateId, candidate, rule.if_type, rule.if_value)) {
      for (const [placedId, placedItem] of placedItems) {
        if (matches(placedId, placedItem, rule.then_type, rule.then_value)) {
          return false;
        }
      }
    }
  }

  return true;
}

// ============================================================
// Day Metadata
// ============================================================

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function buildDayMetadata(cycleEvents: CycleEvents): Record<number, DayMeta> {
  const dayMeta: Record<number, DayMeta> = {};

  for (let day = 1; day <= 28; day++) {
    const week = Math.floor((day - 1) / 7) + 1;
    const dow = (day - 1) % 7;

    let chefSpecial: string | null = null;
    for (const meal of ['lunch', 'supper']) {
      const key = `${week}-${dow}-${meal}`;
      const entry = cycleEvents[key];
      if (entry && entry.event_type === 'chef_special') {
        chefSpecial = meal;
        break;
      }
    }

    dayMeta[day] = {
      week,
      day_of_week: dow,
      day_name: DAY_NAMES[dow],
      is_friday: dow === 4,
      chef_special: chefSpecial,
    };
  }

  return dayMeta;
}

// ============================================================
// Pick function
// ============================================================

interface PickOptions {
  queue: QueueState;
  stream: string;
  currentDay: number;
  mealContext: Record<string, string | null>;
  rules: CompatibilityRule[];
  items: Items;
  logs: GeneratorLogs;
  excludeProteins?: Set<string>;
  excludeItems?: Set<string>;
  requireProtein?: string | null;
  preferProtein?: string | null;
  slotLabel?: string;
}

function pick(opts: PickOptions): string {
  const {
    queue, stream, currentDay, mealContext, rules, items, logs,
    excludeProteins = new Set(), excludeItems = new Set(),
    requireProtein = null, preferProtein = null, slotLabel = 'unknown',
  } = opts;

  const candidates = queue.peekAll();

  const preferred: string[] = [];
  const normal: string[] = [];

  for (const itemId of candidates) {
    const item = items[itemId];
    if (!item) continue;
    const avail = (item.availability ?? '').split('|');
    if (!avail.includes(stream)) continue;
    if (excludeProteins.has(item.protein_primary ?? '')) continue;
    if (excludeItems.has(itemId)) continue;
    if (requireProtein && item.protein_primary !== requireProtein) continue;
    if (!isCompatible(itemId, mealContext, rules, items)) continue;

    let isPreferred = false;
    if (preferProtein && item.protein_primary === preferProtein) {
      isPreferred = true;
    }

    if (!isPreferred) {
      for (const placedId of Object.values(mealContext)) {
        if (placedId == null) continue;
        const placedItem = items[placedId];
        if (!placedItem) continue;
        for (const rule of rules) {
          if (rule.relation !== 'prefers') continue;
          if (matches(placedId, placedItem, rule.if_type, rule.if_value)
            && matches(itemId, item, rule.then_type, rule.then_value)) {
            isPreferred = true;
            break;
          }
          if (matches(itemId, item, rule.if_type, rule.if_value)
            && matches(placedId, placedItem, rule.then_type, rule.then_value)) {
            isPreferred = true;
            break;
          }
        }
        if (isPreferred) break;
      }
    }

    if (isPreferred) preferred.push(itemId);
    else normal.push(itemId);
  }

  const ordered = [...preferred, ...normal];
  if (ordered.length > 0) {
    const chosen = ordered[0];
    queue.consume(chosen, currentDay);
    return chosen;
  }

  // Lookahead
  const lookahead: [number, string][] = [];
  for (const itemId of queue.allItems) {
    const item = items[itemId];
    if (!item) continue;
    const avail = (item.availability ?? '').split('|');
    if (!avail.includes(stream)) continue;
    if (excludeProteins.has(item.protein_primary ?? '')) continue;
    if (excludeItems.has(itemId)) continue;
    if (requireProtein && item.protein_primary !== requireProtein) continue;
    if (!isCompatible(itemId, mealContext, rules, items)) continue;
    const lastDay = queue.lastUsedDay[itemId];
    lookahead.push([lastDay ?? -1, itemId]);
  }

  if (lookahead.length > 0) {
    lookahead.sort((a, b) => a[0] - b[0]);
    const chosen = lookahead[0][1];
    queue.consume(chosen, currentDay);
    logs.info.push(`Day ${currentDay} | ${slotLabel} | Queue exhausted, borrowed from full pool.`);
    return chosen;
  }

  // Fallback
  for (const itemId of candidates) {
    const item = items[itemId];
    if (!item) continue;
    const avail = (item.availability ?? '').split('|');
    if (!avail.includes(stream)) continue;
    if (excludeItems.has(itemId)) continue;
    queue.consume(itemId, currentDay);
    logs.violations.push(`Day ${currentDay} | ${slotLabel} | Rules relaxed. Placed ${items[itemId].name}.`);
    return itemId;
  }

  for (const itemId of candidates) {
    const item = items[itemId];
    if (!item) continue;
    const avail = (item.availability ?? '').split('|');
    if (!avail.includes(stream)) continue;
    queue.consume(itemId, currentDay);
    logs.violations.push(`Day ${currentDay} | ${slotLabel} | All rules relaxed. Placed ${items[itemId].name}.`);
    return itemId;
  }

  throw new Error(`pick() failed for '${slotLabel}' on day ${currentDay}.`);
}

// ============================================================
// Hard-coded item IDs
// ============================================================

const BAKED_BANNOCK = 'BAKED_BANNOCK';
const YORKSHIRE_PUDDING = 'YORKSHIRE_PUDDING';
const STUFFING = 'STUFFING';
const CRACKERS = 'CRACKERS';
const PITA_BREAD = 'PITA_BREAD';
const MASHED_POTATOES = 'MASHED_POTATOES';
const ROAST_BEEF = 'ROAST_BEEF_WITH_GRAVY';
const TURKEY = 'TURKEY_WITH_GRAVY_CRANBERRY_SAUCE';
const SPANAKOPITA = 'SPANAKOPITA_WITH_TZATZIKI_SAUCE';
const LETTUCE_TOMATO_ONION_GARNISH = 'LETTUCE_TOMATO_ONION_GARNISH';
const CORN_BREAD = 'CORN_BREAD';
const CHILI_ITEMS = new Set(['BEEF_CHILI', 'THREE_BEAN_CHILI', 'TURKEY_CHILI']);
const MILK = 'MILK';

// ============================================================
// Fill Supper
// ============================================================

type Queues = Record<string, Record<string, Record<string, QueueState>>>;

function fillSupper(
  grid: Grid, queues: Queues, dayMeta: Record<number, DayMeta>,
  items: Items, rules: CompatibilityRule[], logs: GeneratorLogs,
  juiceOrder: string[]
): void {
  const AC_FLIPPED_DAYS = new Set([1, 3, 5]);

  // Pass 1: Entrees - Fridays first
  const fridays = [];
  const nonFridays = [];
  for (let d = 1; d <= 28; d++) {
    if (dayMeta[d].is_friday) fridays.push(d);
    else nonFridays.push(d);
  }

  for (const day of fridays) {
    const chosen = pick({
      queue: queues.cc.supper_entree.primary,
      stream: 'cc', currentDay: day, mealContext: {},
      rules, items, logs, requireProtein: 'fish',
      slotLabel: `Day ${day} supper_entree (Friday fish)`,
    });
    grid[day].supper.supper_entree = { cc: chosen, ac: chosen, ss: chosen };
  }

  for (const day of nonFridays) {
    const chosen = pick({
      queue: queues.cc.supper_entree.primary,
      stream: 'cc', currentDay: day, mealContext: {},
      rules, items, logs,
      slotLabel: `Day ${day} supper_entree`,
    });
    grid[day].supper.supper_entree = { cc: chosen, ac: chosen, ss: chosen };
  }

  // Pass 2: Supporting slots
  for (let day = 1; day <= 28; day++) {
    const acDessertFlipped = AC_FLIPPED_DAYS.has(dayMeta[day].day_of_week);
    const isChefSpecialSupper = dayMeta[day].chef_special === 'supper';
    const entreeId = grid[day].supper.supper_entree.cc!;
    const entree = items[entreeId];
    const mealContext: Record<string, string | null> = { supper_entree: entreeId };

    // Starch2
    let starch2Cc: string | null = null;
    let starch2Ac: string | null = null;
    let starch2Ss: string | null = null;

    if (dayMeta[day].is_friday) {
      starch2Cc = BAKED_BANNOCK; starch2Ac = BAKED_BANNOCK; starch2Ss = BAKED_BANNOCK;
    } else if (entreeId === ROAST_BEEF) {
      starch2Cc = YORKSHIRE_PUDDING; starch2Ac = YORKSHIRE_PUDDING; starch2Ss = YORKSHIRE_PUDDING;
    } else if (entreeId === TURKEY) {
      starch2Cc = STUFFING; starch2Ss = STUFFING;
    }
    grid[day].supper.supper_starch2 = { cc: starch2Cc, ac: starch2Ac, ss: starch2Ss };

    // Vegetables
    const vegId = pick({
      queue: queues.cc.supper_veg.primary,
      stream: 'cc', currentDay: day, mealContext, rules, items, logs,
      slotLabel: `Day ${day} supper_veg`,
    });
    grid[day].supper.supper_veg = { cc: vegId, ac: vegId, ss: vegId };
    mealContext.supper_veg = vegId;

    let veg2Id: string | null = null;
    if (items[vegId]?.vegetable_type === 'Single' && queues.cc?.supper_veg2?.primary) {
      veg2Id = pick({
        queue: queues.cc.supper_veg2.primary,
        stream: 'cc', currentDay: day, mealContext, rules, items, logs,
        excludeItems: new Set([vegId]),
        slotLabel: `Day ${day} supper_veg2`,
      });
    }
    grid[day].supper.supper_veg2 = { cc: veg2Id, ac: veg2Id, ss: veg2Id };

    // Primary Starch
    const ens = (entree.entree_needs_starch ?? '').split('|');
    let needsStarchCc = ens.includes('cc');
    let needsStarchAc = ens.includes('ac');
    let needsStarchSs = ens.includes('ss');
    const ccStarch2Sole = [YORKSHIRE_PUDDING, STUFFING].includes(starch2Cc!);
    const acStarch2Sole = starch2Ac === YORKSHIRE_PUDDING;
    const ssStarch2Sole = [YORKSHIRE_PUDDING, STUFFING].includes(starch2Ss!);

    if (items[vegId]?.veg_contains_starch === true) {
      needsStarchCc = false; needsStarchAc = false; needsStarchSs = false;
    }

    let starchCc: string | null = null;
    let starchAc: string | null = null;
    let starchSs: string | null = null;

    if (needsStarchCc && !ccStarch2Sole) {
      starchCc = pick({
        queue: queues.cc.supper_starch.primary,
        stream: 'cc', currentDay: day, mealContext, rules, items, logs,
        slotLabel: `Day ${day} supper_starch`,
      });
    }

    if (needsStarchAc && !acStarch2Sole) {
      if (starchCc && (items[starchCc].availability ?? '').split('|').includes('ac')) {
        starchAc = starchCc;
      } else if (queues.ac?.supper_starch?.primary) {
        starchAc = pick({
          queue: queues.ac.supper_starch.primary,
          stream: 'ac', currentDay: day, mealContext, rules, items, logs,
          slotLabel: `Day ${day} supper_starch (ac)`,
        });
      }
    }

    if (needsStarchSs && !ssStarch2Sole) {
      if (starchCc && (items[starchCc].availability ?? '').split('|').includes('ss')) {
        starchSs = starchCc;
      } else if (queues.ss?.supper_starch?.primary) {
        starchSs = pick({
          queue: queues.ss.supper_starch.primary,
          stream: 'ss', currentDay: day, mealContext, rules, items, logs,
          slotLabel: `Day ${day} supper_starch (ss)`,
        });
      }
    }

    grid[day].supper.supper_starch = { cc: starchCc, ac: starchAc, ss: starchSs };
    if (starchCc) mealContext.supper_starch = starchCc;

    // Alternate Entree
    const primaryProtein = entree.protein_primary;
    const altMealContext: Record<string, string | null> = { supper_veg: vegId };
    const altEntreeId = pick({
      queue: queues.cc.supper_entree_alt.alternate,
      stream: 'cc', currentDay: day, mealContext: altMealContext,
      rules, items, logs,
      excludeProteins: primaryProtein ? new Set([primaryProtein]) : undefined,
      slotLabel: `Day ${day} supper_entree_alt`,
    });
    grid[day].supper.supper_entree_alt = { cc: altEntreeId, ac: altEntreeId, ss: altEntreeId };

    // Alternate Starch
    const altEntree = items[altEntreeId];
    let altStarchCc: string | null = null;
    let altStarchAc: string | null = null;
    let altStarchSs: string | null = null;

    if (altEntreeId === SPANAKOPITA) {
      altStarchCc = PITA_BREAD; altStarchAc = PITA_BREAD; altStarchSs = PITA_BREAD;
    } else if (!isChefSpecialSupper) {
      const altEns = (altEntree.entree_needs_starch ?? '').split('|');
      if (altEns.some(s => ['cc', 'ac', 'ss'].includes(s))) {
        if (starchCc !== MASHED_POTATOES) altStarchCc = MASHED_POTATOES;
        if (starchAc !== MASHED_POTATOES) altStarchAc = MASHED_POTATOES;
        if (starchSs !== MASHED_POTATOES) altStarchSs = MASHED_POTATOES;
      }
    }
    grid[day].supper.supper_starch_alt = { cc: altStarchCc, ac: altStarchAc, ss: altStarchSs };

    // Dessert
    const ccDessertId = pick({
      queue: queues.cc.supper_dessert.primary,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      slotLabel: `Day ${day} supper_dessert (cc)`,
    });
    const ccFruitId = pick({
      queue: queues.cc.supper_fruit_alt.alternate,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      slotLabel: `Day ${day} supper_fruit_alt (cc)`,
    });

    grid[day].supper.supper_dessert = { cc: ccDessertId };
    grid[day].supper.supper_fruit_alt = { cc: ccFruitId };
    grid[day].supper.supper_dessert_alt = {};

    const ccDessertIsPie = items[ccDessertId]?.food_subtype === 'pie';

    let acPrimaryId: string;
    let acAltId: string;

    if (!acDessertFlipped) {
      acPrimaryId = ccDessertIsPie
        ? pick({ queue: queues.ac.supper_dessert.primary, stream: 'ac', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} supper_dessert (ac pie)` })
        : ccDessertId;
      acAltId = ccFruitId;
    } else {
      acPrimaryId = ccFruitId;
      acAltId = ccDessertIsPie
        ? pick({ queue: queues.ac.supper_dessert.primary, stream: 'ac', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} supper_dessert_alt (ac pie flip)` })
        : ccDessertId;
    }

    grid[day].supper.supper_dessert.ac = acPrimaryId;
    grid[day].supper.supper_dessert_alt!.ac = acAltId;

    // SS dessert
    const ccDessSsAvail = (items[ccDessertId]?.availability ?? '').split('|').includes('ss');
    const ssDessertId = ccDessSsAvail ? ccDessertId : (
      queues.ss?.supper_dessert?.primary
        ? pick({ queue: queues.ss.supper_dessert.primary, stream: 'ss', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} supper_dessert (ss)` })
        : ccDessertId
    );
    grid[day].supper.supper_dessert.ss = ssDessertId;
    grid[day].supper.supper_fruit_alt.ss = ccFruitId;

    // Juice
    const juiceId = juiceOrder[(day - 1 + 2) % 3];
    grid[day].supper.supper_juice = { cc: juiceId, ac: juiceId, ss: juiceId };
  }
}

// ============================================================
// Fill Lunch
// ============================================================

function fillLunch(
  grid: Grid, queues: Queues, _dayMeta: Record<number, DayMeta>,
  items: Items, rules: CompatibilityRule[], logs: GeneratorLogs,
  juiceOrder: string[]
): void {
  // Pass 1: Entrees
  for (let day = 1; day <= 28; day++) {
    const ccChosen = pick({
      queue: queues.cc.lunch_entree.primary,
      stream: 'cc', currentDay: day, mealContext: {},
      rules, items, logs,
      slotLabel: `Day ${day} lunch_entree (cc)`,
    });

    const ccAvail = (items[ccChosen].availability ?? '').split('|');
    const acChosen = ccAvail.includes('ac') ? ccChosen : pick({
      queue: queues.ac.lunch_entree.primary,
      stream: 'ac', currentDay: day, mealContext: {},
      rules, items, logs,
      slotLabel: `Day ${day} lunch_entree (ac)`,
    });
    const ssChosen = ccAvail.includes('ss') ? ccChosen : (
      queues.ss?.lunch_entree?.primary
        ? pick({ queue: queues.ss.lunch_entree.primary, stream: 'ss', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} lunch_entree (ss)` })
        : ccChosen
    );

    grid[day].lunch.lunch_entree = { cc: ccChosen, ac: acChosen, ss: ssChosen };
  }

  // Pass 2: Supporting slots
  for (let day = 1; day <= 28; day++) {
    const ccEntreeId = grid[day].lunch.lunch_entree.cc!;
    const acEntreeId = grid[day].lunch.lunch_entree.ac!;
    const ssEntreeId = grid[day].lunch.lunch_entree.ss!;
    const ccEntree = items[ccEntreeId];
    const isBurgerDay = ccEntree.food_subtype === 'burger';
    const isChiliDay = CHILI_ITEMS.has(ccEntreeId);
    const mealContext: Record<string, string | null> = { lunch_entree: ccEntreeId };

    // Starch
    const ens = (ccEntree.entree_needs_starch ?? '').split('|');
    let starchCc: string | null = null;
    let starchAc: string | null = null;
    let starchSs: string | null = null;

    if (ens.includes('cc') && !isChiliDay) {
      starchCc = pick({
        queue: queues.cc.lunch_starch.primary,
        stream: 'cc', currentDay: day, mealContext, rules, items, logs,
        slotLabel: `Day ${day} lunch_starch`,
      });
      if (starchCc) {
        const starchAvail = (items[starchCc].availability ?? '').split('|');
        if (ens.includes('ac')) {
          starchAc = starchAvail.includes('ac') ? starchCc : (
            queues.ac?.lunch_starch?.primary
              ? pick({ queue: queues.ac.lunch_starch.primary, stream: 'ac', currentDay: day, mealContext: { lunch_entree: acEntreeId }, rules, items, logs, slotLabel: `Day ${day} lunch_starch (ac)` })
              : starchCc
          );
        }
        if (ens.includes('ss')) {
          starchSs = starchAvail.includes('ss') ? starchCc : (
            queues.ss?.lunch_starch?.primary
              ? pick({ queue: queues.ss.lunch_starch.primary, stream: 'ss', currentDay: day, mealContext: { lunch_entree: ssEntreeId }, rules, items, logs, slotLabel: `Day ${day} lunch_starch (ss)` })
              : starchCc
          );
        }
      }
    }

    if (isChiliDay) {
      starchCc = CORN_BREAD; starchAc = CORN_BREAD; starchSs = CORN_BREAD;
    }

    grid[day].lunch.lunch_starch = { cc: starchCc, ac: starchAc, ss: starchSs };
    if (starchCc) mealContext.lunch_starch = starchCc;

    // Soup
    const soupId = pick({
      queue: queues.cc.lunch_soup.primary,
      stream: 'cc', currentDay: day, mealContext, rules, items, logs,
      slotLabel: `Day ${day} lunch_soup`,
    });
    grid[day].lunch.lunch_soup = { cc: soupId, ac: soupId, ss: soupId };
    grid[day].lunch.lunch_crackers = { cc: CRACKERS, ac: CRACKERS, ss: CRACKERS };
    mealContext.lunch_soup = soupId;

    // Vegetables
    if (isBurgerDay) {
      grid[day].lunch.lunch_veg = {
        cc: LETTUCE_TOMATO_ONION_GARNISH,
        ac: LETTUCE_TOMATO_ONION_GARNISH,
        ss: LETTUCE_TOMATO_ONION_GARNISH,
      };
    } else {
      const vegId = pick({
        queue: queues.cc.lunch_veg.primary,
        stream: 'cc', currentDay: day, mealContext, rules, items, logs,
        slotLabel: `Day ${day} lunch_veg`,
      });
      grid[day].lunch.lunch_veg = { cc: vegId, ac: vegId, ss: vegId };
      mealContext.lunch_veg = vegId;
    }

    // Alt Veg
    const primaryVegId = isBurgerDay ? LETTUCE_TOMATO_ONION_GARNISH : (mealContext.lunch_veg ?? null);
    const vegAltCtx: Record<string, string | null> = primaryVegId ? { lunch_veg: primaryVegId } : {};
    const excludeVeg = primaryVegId ? new Set([primaryVegId]) : new Set<string>();

    const altVegCc = pick({
      queue: queues.cc.lunch_veg_alt.alternate,
      stream: 'cc', currentDay: day, mealContext: vegAltCtx, rules, items, logs,
      excludeItems: excludeVeg,
      slotLabel: `Day ${day} lunch_veg_alt (cc)`,
    });

    const altVegCcAvail = (items[altVegCc].availability ?? '').split('|');
    const altVegAc = altVegCcAvail.includes('ac') ? altVegCc : (
      queues.ac?.lunch_veg_alt?.alternate
        ? pick({ queue: queues.ac.lunch_veg_alt.alternate, stream: 'ac', currentDay: day, mealContext: vegAltCtx, rules, items, logs, excludeItems: excludeVeg, slotLabel: `Day ${day} lunch_veg_alt (ac)` })
        : altVegCc
    );
    const altVegSs = altVegCcAvail.includes('ss') ? altVegCc : (
      queues.ss?.lunch_veg_alt?.alternate
        ? pick({ queue: queues.ss.lunch_veg_alt.alternate, stream: 'ss', currentDay: day, mealContext: vegAltCtx, rules, items, logs, excludeItems: excludeVeg, slotLabel: `Day ${day} lunch_veg_alt (ss)` })
        : altVegCc
    );

    grid[day].lunch.lunch_veg_alt = { cc: altVegCc, ac: altVegAc, ss: altVegSs };

    // Alt Entree
    const primaryProtein = ccEntree.protein_primary;
    const altEntreeCc = pick({
      queue: queues.cc.lunch_entree_alt.alternate,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      excludeProteins: primaryProtein ? new Set([primaryProtein]) : undefined,
      slotLabel: `Day ${day} lunch_entree_alt`,
    });

    const altCcAvail = (items[altEntreeCc].availability ?? '').split('|');
    const altEntreeAc = altCcAvail.includes('ac') ? altEntreeCc : (
      queues.ac?.lunch_entree_alt?.alternate
        ? pick({ queue: queues.ac.lunch_entree_alt.alternate, stream: 'ac', currentDay: day, mealContext: {}, rules, items, logs, excludeProteins: items[acEntreeId]?.protein_primary ? new Set([items[acEntreeId].protein_primary!]) : undefined, slotLabel: `Day ${day} lunch_entree_alt (ac)` })
        : altEntreeCc
    );
    const altEntreeSs = altCcAvail.includes('ss') ? altEntreeCc : (
      queues.ss?.lunch_entree_alt?.alternate
        ? pick({ queue: queues.ss.lunch_entree_alt.alternate, stream: 'ss', currentDay: day, mealContext: {}, rules, items, logs, excludeProteins: items[ssEntreeId]?.protein_primary ? new Set([items[ssEntreeId].protein_primary!]) : undefined, slotLabel: `Day ${day} lunch_entree_alt (ss)` })
        : altEntreeCc
    );

    grid[day].lunch.lunch_entree_alt = { cc: altEntreeCc, ac: altEntreeAc, ss: altEntreeSs };

    // Alt Starch
    let altStarchCc: string | null = null;
    let altStarchAc: string | null = null;
    let altStarchSs: string | null = null;
    if (altEntreeCc === SPANAKOPITA || altEntreeAc === SPANAKOPITA || altEntreeSs === SPANAKOPITA) {
      altStarchCc = PITA_BREAD; altStarchAc = PITA_BREAD; altStarchSs = PITA_BREAD;
    }
    grid[day].lunch.lunch_starch_alt = { cc: altStarchCc, ac: altStarchAc, ss: altStarchSs };

    // Dessert
    const dessertCc = pick({
      queue: queues.cc.lunch_dessert.primary,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      slotLabel: `Day ${day} lunch_dessert (cc)`,
    });
    const dessertAvail = (items[dessertCc].availability ?? '').split('|');
    const dessertAc = dessertAvail.includes('ac') ? dessertCc : (
      queues.ac?.lunch_dessert?.primary
        ? pick({ queue: queues.ac.lunch_dessert.primary, stream: 'ac', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} lunch_dessert (ac)` })
        : dessertCc
    );
    const dessertSs = dessertAvail.includes('ss') ? dessertCc : (
      queues.ss?.lunch_dessert?.primary
        ? pick({ queue: queues.ss.lunch_dessert.primary, stream: 'ss', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} lunch_dessert (ss)` })
        : dessertCc
    );
    grid[day].lunch.lunch_dessert = { cc: dessertCc, ac: dessertAc, ss: dessertSs };

    // Juice
    grid[day].lunch.lunch_juice = {
      cc: juiceOrder[(day - 1 + 1) % 3],
      ac: juiceOrder[(day - 1 + 1) % 3],
      ss: juiceOrder[(day - 1 + 1) % 3],
    };
  }
}

// ============================================================
// Fill Breakfast
// ============================================================

function fillBreakfast(
  grid: Grid, queues: Queues, dayMeta: Record<number, DayMeta>,
  items: Items, rules: CompatibilityRule[], logs: GeneratorLogs,
  juiceOrder: string[]
): void {
  const AC_FLIPPED_DAYS = new Set([1, 3, 5]);

  for (let day = 1; day <= 28; day++) {
    const acCerealFlipped = AC_FLIPPED_DAYS.has(dayMeta[day].day_of_week);

    // Milk
    grid[day].breakfast.breakfast_milk = { cc: MILK, ac: MILK, ss: MILK };

    // Juice
    grid[day].breakfast.breakfast_juice = {
      cc: juiceOrder[(day - 1) % 3],
      ac: juiceOrder[(day - 1) % 3],
      ss: juiceOrder[(day - 1) % 3],
    };

    // Fruit
    const fruitId = pick({
      queue: queues.cc.breakfast_fruit.primary,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      slotLabel: `Day ${day} breakfast_fruit`,
    });
    grid[day].breakfast.breakfast_fruit = { cc: fruitId, ac: fruitId, ss: fruitId };

    // Entree
    const ccEntreeId = pick({
      queue: queues.cc.breakfast_entree.primary,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      slotLabel: `Day ${day} breakfast_entree (cc)`,
    });
    const ccAvail = (items[ccEntreeId].availability ?? '').split('|');
    const acEntreeId = ccAvail.includes('ac') ? ccEntreeId : (
      queues.ac?.breakfast_entree?.primary
        ? pick({ queue: queues.ac.breakfast_entree.primary, stream: 'ac', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} breakfast_entree (ac)` })
        : ccEntreeId
    );
    const ssEntreeId = ccAvail.includes('ss') ? ccEntreeId : (
      queues.ss?.breakfast_entree?.primary
        ? pick({ queue: queues.ss.breakfast_entree.primary, stream: 'ss', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} breakfast_entree (ss)` })
        : ccEntreeId
    );
    grid[day].breakfast.breakfast_entree = { cc: ccEntreeId, ac: acEntreeId, ss: ssEntreeId };

    // Cereal hot + cold
    const ccCerealHotId = pick({
      queue: queues.cc.breakfast_cereal_hot.primary,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      slotLabel: `Day ${day} breakfast_cereal_hot (cc)`,
    });
    const ccCerealColdId = pick({
      queue: queues.cc.breakfast_cereal_cold_alt.alternate,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      slotLabel: `Day ${day} breakfast_cereal_cold_alt (cc)`,
    });

    const acCerealPrimary = acCerealFlipped ? ccCerealColdId : ccCerealHotId;
    const acCerealAlt = acCerealFlipped ? ccCerealHotId : ccCerealColdId;

    grid[day].breakfast.breakfast_cereal_hot = { cc: ccCerealHotId, ac: acCerealPrimary, ss: ccCerealHotId };
    grid[day].breakfast.breakfast_cereal_cold_alt = { cc: ccCerealColdId, ac: acCerealAlt, ss: ccCerealColdId };

    // Starch
    const ccStarchId = pick({
      queue: queues.cc.breakfast_starch.primary,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      slotLabel: `Day ${day} breakfast_starch (cc)`,
    });
    const starchAvail = (items[ccStarchId].availability ?? '').split('|');
    const acStarchId = starchAvail.includes('ac') ? ccStarchId : (
      queues.ac?.breakfast_starch?.primary
        ? pick({ queue: queues.ac.breakfast_starch.primary, stream: 'ac', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} breakfast_starch (ac)` })
        : ccStarchId
    );
    const ssStarchId = starchAvail.includes('ss') ? ccStarchId : (
      queues.ss?.breakfast_starch?.primary
        ? pick({ queue: queues.ss.breakfast_starch.primary, stream: 'ss', currentDay: day, mealContext: {}, rules, items, logs, slotLabel: `Day ${day} breakfast_starch (ss)` })
        : ccStarchId
    );
    grid[day].breakfast.breakfast_starch = { cc: ccStarchId, ac: acStarchId, ss: ssStarchId };

    // Alt Starch
    const ccStarchAltId = pick({
      queue: queues.cc.breakfast_starch_alt.alternate,
      stream: 'cc', currentDay: day, mealContext: {}, rules, items, logs,
      excludeItems: new Set([ccStarchId]),
      slotLabel: `Day ${day} breakfast_starch_alt (cc)`,
    });
    const starchAltAvail = (items[ccStarchAltId].availability ?? '').split('|');
    const acStarchAltId = starchAltAvail.includes('ac') ? ccStarchAltId : (
      queues.ac?.breakfast_starch_alt?.alternate
        ? pick({ queue: queues.ac.breakfast_starch_alt.alternate, stream: 'ac', currentDay: day, mealContext: {}, rules, items, logs, excludeItems: new Set([acStarchId]), slotLabel: `Day ${day} breakfast_starch_alt (ac)` })
        : ccStarchAltId
    );
    const ssStarchAltId = starchAltAvail.includes('ss') ? ccStarchAltId : (
      queues.ss?.breakfast_starch_alt?.alternate
        ? pick({ queue: queues.ss.breakfast_starch_alt.alternate, stream: 'ss', currentDay: day, mealContext: {}, rules, items, logs, excludeItems: new Set([ssStarchId]), slotLabel: `Day ${day} breakfast_starch_alt (ss)` })
        : ccStarchAltId
    );
    grid[day].breakfast.breakfast_starch_alt = { cc: ccStarchAltId, ac: acStarchAltId, ss: ssStarchAltId };
  }
}

// ============================================================
// Build Empty Grid
// ============================================================

function buildEmptyGrid(): Grid {
  const grid: Grid = {};
  for (let day = 1; day <= 28; day++) {
    grid[day] = { supper: {}, lunch: {}, breakfast: {} };
  }
  return grid;
}

// ============================================================
// Main Generate
// ============================================================

export function generate(data: DataBundle, seed = 42): { grid: Grid; logs: GeneratorLogs } {
  const { items, pools, slots, rules, cycle_events } = data;
  const rng = new SeededRNG(seed);

  const JUICE_IDS = ['APPLE_JUICE', 'CRANBERRY_JUICE', 'ORANGE_JUICE'];
  const juiceOrder = rng.sample(JUICE_IDS, 3);

  const grid = buildEmptyGrid();
  const logs: GeneratorLogs = { violations: [], info: [] };
  const dayMeta = buildDayMetadata(cycle_events);
  const queues = buildQueues(pools, slots, rng, items);

  fillSupper(grid, queues, dayMeta, items, rules, logs, juiceOrder);
  fillLunch(grid, queues, dayMeta, items, rules, logs, juiceOrder);
  fillBreakfast(grid, queues, dayMeta, items, rules, logs, juiceOrder);

  // Summary
  let fishFridays = 0;
  for (let day = 1; day <= 28; day++) {
    if (dayMeta[day].is_friday) {
      const eid = grid[day].supper.supper_entree?.cc;
      if (eid && items[eid]?.protein_primary === 'fish') fishFridays++;
    }
  }
  logs.info.unshift(`Fish Fridays: ${fishFridays}/4`);

  return { grid, logs };
}
