// ============================================================
// NH Menu Generator — Load Phase (TypeScript port)
// ============================================================
// Reads the Excel database using SheetJS and validates it.

import * as XLSX from 'xlsx';
import type {
  Items, Pools, Slots, CompatibilityRule, Variants, CycleEvents,
  DataBundle, MenuItem, MenuSlot, ConceptVariantEntry,
} from './types';

// Raw JSON shape: { sheetName: unknown[][] }
type RawSheets = Record<string, unknown[][]>;

function sheetToRowsFromWb(wb: XLSX.WorkBook, sheetName: string): unknown[][] {
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error(`Sheet "${sheetName}" not found in workbook.`);
  return XLSX.utils.sheet_to_json(ws, { header: 1 }) as unknown[][];
}

function parseRows(raw: unknown[][], headerRow = 2): Record<string, unknown>[] {
  if (raw.length <= headerRow) return [];

  const headers = (raw[headerRow] as unknown[]).map(h => String(h ?? ''));
  const rows: Record<string, unknown>[] = [];

  for (let i = headerRow + 1; i < raw.length; i++) {
    const row = raw[i] as unknown[];
    if (!row || !row[0]) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = row[idx] ?? null;
    });
    rows.push(obj);
  }
  return rows;
}

function getSheetRows(source: XLSX.WorkBook | RawSheets, sheetName: string): unknown[][] {
  if ('SheetNames' in source) {
    return sheetToRowsFromWb(source as XLSX.WorkBook, sheetName);
  }
  const raw = (source as RawSheets)[sheetName];
  if (!raw) throw new Error(`Sheet "${sheetName}" not found in data.`);
  return raw;
}

function parseSheet(source: XLSX.WorkBook | RawSheets, sheetName: string, headerRow = 2): Record<string, unknown>[] {
  return parseRows(getSheetRows(source, sheetName), headerRow);
}

export function loadItems(wb: XLSX.WorkBook | RawSheets): Items {
  const rows = parseSheet(wb, 'items');
  const items: Items = {};

  for (const row of rows) {
    if (row.active !== true && row.active !== 'TRUE' && row.active !== 1) continue;
    const item: MenuItem = {
      item_id: String(row.item_id),
      name: String(row.name ?? ''),
      food_category: String(row.food_category ?? ''),
      food_subtype: row.food_subtype ? String(row.food_subtype) : null,
      protein_primary: row.protein_primary ? String(row.protein_primary) : null,
      sauce_type: row.sauce_type ? String(row.sauce_type) : null,
      cuisine_hint: row.cuisine_hint ? String(row.cuisine_hint) : null,
      vegetable_type: row.vegetable_type ? String(row.vegetable_type) : null,
      availability: row.availability ? String(row.availability) : null,
      max_per_cycle: row.max_per_cycle != null ? Number(row.max_per_cycle) : null,
      active: true,
      item_role: String(row.item_role ?? 'schedulable'),
      entree_needs_starch: row.entree_needs_starch ? String(row.entree_needs_starch) : null,
      veg_contains_starch: row.veg_contains_starch === true || row.veg_contains_starch === 'TRUE' || row.veg_contains_starch === 1 ? true : null,
      starch_included: row.starch_included === true || row.starch_included === 'TRUE' || row.starch_included === 1 ? true : null,
      ...row,
    };
    items[item.item_id] = item;
  }

  return items;
}

export function loadItemSlots(wb: XLSX.WorkBook | RawSheets, items: Items): Pools {
  const rows = parseSheet(wb, 'item_slots');
  const pools: Pools = {};

  for (const row of rows) {
    const item_id = String(row.item_id);
    const meal_slot = String(row.meal_slot);
    const stream = String(row.stream);
    const service_role = String(row.service_role);

    if (!(item_id in items)) continue;
    if (items[item_id].item_role !== 'schedulable') continue;

    if (!pools[stream]) pools[stream] = {};
    if (!pools[stream][meal_slot]) pools[stream][meal_slot] = {};
    if (!pools[stream][meal_slot][service_role]) pools[stream][meal_slot][service_role] = [];
    pools[stream][meal_slot][service_role].push(item_id);
  }

  return pools;
}

export function loadMenuSlots(wb: XLSX.WorkBook | RawSheets): Slots {
  const rows = parseSheet(wb, 'menu_slots');
  const slots: Slots = {};

  for (const row of rows) {
    const slot: MenuSlot = {
      meal_slot: String(row.meal_slot),
      streams: String(row.streams ?? ''),
      mandatory: !!row.mandatory,
      trigger_condition: row.trigger_condition ? String(row.trigger_condition) : null,
      days_before_repeat: row.days_before_repeat != null ? Number(row.days_before_repeat) : null,
      notes: row.notes ? String(row.notes) : null,
    };
    slots[slot.meal_slot] = slot;
  }

  return slots;
}

export function loadCompatibility(wb: XLSX.WorkBook | RawSheets): CompatibilityRule[] {
  const rows = parseSheet(wb, 'compatibility');
  const rules: CompatibilityRule[] = [];

  for (const row of rows) {
    rules.push({
      rule_id: String(row.rule_id),
      if_type: String(row.if_type),
      if_value: String(row.if_value).split('|'),
      relation: String(row.relation),
      then_type: String(row.then_type),
      then_value: String(row.then_value).split('|'),
      applies_to_meal: row.applies_to_meal ? String(row.applies_to_meal) : null,
      applies_to_slot: row.applies_to_slot ? String(row.applies_to_slot) : null,
      notes: row.notes ? String(row.notes) : null,
    });
  }

  return rules;
}

export function loadConceptVariants(wb: XLSX.WorkBook | RawSheets): Variants {
  const rows = parseSheet(wb, 'concept_item_variants');
  const variants: Variants = {};

  for (const row of rows) {
    const concept_id = String(row.concept_item_id);
    const site_group = String(row.site_group);

    if (!variants[concept_id]) variants[concept_id] = {};
    variants[concept_id][site_group] = {
      item_id: String(row.variant_item_id),
      variant_type: row.variant_type ? String(row.variant_type) : null,
      canonical: row.canonical === true || row.canonical === 'TRUE' || row.canonical === 1 ? true : null,
    } as ConceptVariantEntry;
  }

  return variants;
}

export function loadCycleEvents(wb: XLSX.WorkBook | RawSheets): CycleEvents {
  const rows = parseSheet(wb, 'cycle_events');
  const events: CycleEvents = {};

  for (const row of rows) {
    const key = `${Number(row.week)}-${Number(row.day_of_week)}-${String(row.meal)}`;
    events[key] = {
      event_type: String(row.event_type),
      notes: String(row.notes ?? ''),
    };
  }

  return events;
}

export function validate(items: Items, pools: Pools, _slots: Slots, rules: CompatibilityRule[], variants: Variants): string[] {
  const errors: string[] = [];

  for (const stream in pools) {
    for (const slot in pools[stream]) {
      for (const role in pools[stream][slot]) {
        for (const item_id of pools[stream][slot][role]) {
          if (!(item_id in items)) {
            errors.push(`item_slots references '${item_id}' (slot: ${slot}, stream: ${stream}) but this item_id does not exist.`);
          }
        }
        if (pools[stream][slot][role].length === 0) {
          errors.push(`Pool for stream='${stream}', slot='${slot}', role='${role}' is empty.`);
        }
      }
    }
  }

  for (const rule of rules) {
    if (rule.if_type === 'item') {
      for (const id of rule.if_value) {
        if (!(id in items)) errors.push(`Rule ${rule.rule_id} references '${id}' in if_value but item missing.`);
      }
    }
    if (rule.then_type === 'item') {
      for (const id of rule.then_value) {
        if (!(id in items)) errors.push(`Rule ${rule.rule_id} references '${id}' in then_value but item missing.`);
      }
    }
  }

  for (const concept_id in variants) {
    for (const site_group in variants[concept_id]) {
      const entry = variants[concept_id][site_group];
      if (!(entry.item_id in items)) {
        errors.push(`Concept '${concept_id}' (${site_group}) points to '${entry.item_id}' which does not exist.`);
      }
    }
  }

  return errors;
}

function loadFromSource(source: XLSX.WorkBook | RawSheets): { data: DataBundle | null; errors: string[]; summary: string[] } {
  const summary: string[] = [];

  const items = loadItems(source);
  summary.push(`${Object.keys(items).length} items loaded`);

  const pools = loadItemSlots(source, items);
  const slots = loadMenuSlots(source);
  const rules = loadCompatibility(source);
  const variants = loadConceptVariants(source);
  const cycle_events = loadCycleEvents(source);

  summary.push(`${rules.length} compatibility rules loaded`);
  summary.push(`${Object.keys(slots).length} meal slots loaded`);
  summary.push(`${Object.keys(variants).length} concept variants loaded`);
  summary.push(`${Object.keys(cycle_events).length} cycle events loaded`);

  const errors = validate(items, pools, slots, rules, variants);
  if (errors.length > 0) {
    return { data: null, errors, summary };
  }

  return {
    data: { items, pools, slots, rules, variants, cycle_events },
    errors: [],
    summary,
  };
}

export function loadDatabase(arrayBuffer: ArrayBuffer): { data: DataBundle | null; errors: string[]; summary: string[] } {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  return loadFromSource(wb);
}

export function loadDatabaseFromJson(json: Record<string, unknown[][]>): { data: DataBundle | null; errors: string[]; summary: string[] } {
  return loadFromSource(json as RawSheets);
}
