// ============================================================
// NH Menu Generator — TypeScript Type Definitions
// ============================================================

export interface MenuItem {
  item_id: string;
  name: string;
  food_category: string;
  food_subtype: string | null;
  protein_primary: string | null;
  sauce_type: string | null;
  cuisine_hint: string | null;
  vegetable_type: string | null;
  availability: string | null;
  max_per_cycle: number | null;
  active: boolean;
  item_role: string;
  entree_needs_starch: string | null;
  veg_contains_starch: boolean | null;
  starch_included: boolean | null;
  [key: string]: unknown;
}

export type Items = Record<string, MenuItem>;

// pools[stream][slot][role] = item_id[]
export type Pools = Record<string, Record<string, Record<string, string[]>>>;

export interface MenuSlot {
  meal_slot: string;
  streams: string;
  mandatory: boolean;
  trigger_condition: string | null;
  days_before_repeat: number | null;
  notes: string | null;
  [key: string]: unknown;
}

export type Slots = Record<string, MenuSlot>;

export interface CompatibilityRule {
  rule_id: string;
  if_type: string;
  if_value: string[];
  relation: string;
  then_type: string;
  then_value: string[];
  applies_to_meal: string | null;
  applies_to_slot: string | null;
  notes: string | null;
}

export interface ConceptVariantEntry {
  item_id: string;
  variant_type: string | null;
  canonical: boolean | null;
}

// variants[concept_id][site_group] = entry
export type Variants = Record<string, Record<string, ConceptVariantEntry>>;

export interface CycleEvent {
  event_type: string;
  notes: string;
}

// key = "week-dow-meal"
export type CycleEvents = Record<string, CycleEvent>;

export interface DataBundle {
  items: Items;
  pools: Pools;
  slots: Slots;
  rules: CompatibilityRule[];
  variants: Variants;
  cycle_events: CycleEvents;
}

// StreamSlot: { cc: item_id | null, ac: item_id | null, ss: item_id | null }
export type StreamSlot = Record<string, string | null>;

// MealSlots: { slot_name: StreamSlot }
export type MealSlots = Record<string, StreamSlot>;

// DayGrid: { supper: MealSlots, lunch: MealSlots, breakfast: MealSlots }
export type DayGrid = {
  supper: MealSlots;
  lunch: MealSlots;
  breakfast: MealSlots;
};

// Grid: { [day 1-28]: DayGrid }
export type Grid = Record<number, DayGrid>;

export interface GeneratorLogs {
  violations: string[];
  info: string[];
}

export interface DayMeta {
  week: number;
  day_of_week: number;
  day_name: string;
  is_friday: boolean;
  chef_special: string | null;
}

export type ViewMode = 'cc_ss' | 'ac' | 'combined';
export type ExportFormat = 'excel' | 'pdf';
