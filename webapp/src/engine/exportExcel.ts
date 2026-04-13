// ============================================================
// NH Menu Generator — Excel Export (TypeScript port of render.py)
// ============================================================

import * as XLSX from 'xlsx';
import type { Grid, Items, Variants, CycleEvents, ViewMode } from './types';

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function n(itemId: string | null | undefined, items: Items): string {
  if (!itemId) return '';
  return items[itemId]?.name ?? '';
}

function buildRegionalLookup(variants: Variants, items: Items): Record<string, string> {
  const lookup: Record<string, string> = {};
  for (const conceptId in variants) {
    const groups = variants[conceptId];
    const kel = groups.kel;
    const edm = groups.edm;
    if (kel && edm && kel.variant_type === 'regional' && kel.item_id in items && edm.item_id in items) {
      lookup[kel.item_id] = edm.item_id;
    }
  }
  return lookup;
}

function reg(itemId: string | null | undefined, items: Items, regLookup: Record<string, string>, longForm = false): string {
  const name = n(itemId, items);
  if (!name || !itemId) return '';
  const edmId = regLookup[itemId];
  if (edmId) {
    const edmName = n(edmId, items);
    return longForm ? `Kelowna: ${name}\nEdmonton: ${edmName}` : `Kel: ${name}\nEdm: ${edmName}`;
  }
  return name;
}

function comb(ccId: string | null | undefined, acId: string | null | undefined, items: Items, regLookup: Record<string, string>, sep = '\n', longForm = false): string {
  if (ccId === acId) return reg(ccId, items, regLookup, longForm);
  const ccName = ccId ? reg(ccId, items, regLookup, longForm) : '';
  const acName = acId ? reg(acId, items, regLookup, longForm) : '';
  if (ccName && acName) return `CC: ${ccName}${sep}AC: ${acName}`;
  if (ccName) return `CC: ${ccName}`;
  if (acName) return `AC: ${acName}`;
  return '';
}

function isCcOnly(itemId: string | null | undefined, items: Items): boolean {
  if (!itemId) return false;
  const avail = (items[itemId]?.availability ?? '');
  return !avail.split('|').includes('ss');
}

function getChef(week: number, dow: number, cycleEvents: CycleEvents): string | null {
  for (const meal of ['lunch', 'supper']) {
    const key = `${week}-${dow}-${meal}`;
    if (cycleEvents[key]?.event_type === 'chef_special') return meal;
  }
  return null;
}

// Row layouts
const R_CC: Record<string, number> = {
  header: 1, bfast_milk: 2, bfast_juice: 3, bfast_fruit: 5, bfast_entree: 7,
  bfast_cereal_hot: 10, bfast_starch: 12, alt_cereal_cold: 14, bfast_starch_alt: 16,
  lunch_juice: 18, lunch_soup: 20, lunch_crackers: 21, lunch_entree: 23,
  lunch_starch: 25, lunch_veg: 27, lunch_adt: 29, lunch_dessert: 30,
  lunch_alt_entree: 32, lunch_alt_starch: 33, lunch_alt_veg: 34,
  supper_juice: 35, supper_entree: 37, supper_starch: 39, supper_starch2: 40,
  supper_veg: 42, supper_veg2: 43, supper_adt: 45, supper_dessert: 46,
  supper_dessert_ss: 47, supper_alt_entree: 49, supper_alt_starch: 51,
  supper_fruit_alt: 53, doc_ref: 54,
};

const R_AC: Record<string, number> = {
  header: 1, bfast_milk: 2, bfast_fruit: 4, bfast_entree: 6,
  bfast_cereal: 9, bfast_starch: 11, alt_cereal_alt: 13, bfast_starch_alt: 15,
  lunch_soup: 18, lunch_crackers: 19, lunch_entree: 21,
  lunch_starch: 23, lunch_veg: 25, lunch_dessert: 27,
  lunch_alt_entree: 29, lunch_alt_starch: 30, lunch_alt_veg: 31,
  supper_entree: 34, supper_starch: 36, supper_starch2: 37,
  supper_veg: 39, supper_veg2: 40, supper_dessert: 42,
  supper_alt_entree: 44, supper_alt_starch: 46, supper_fruit_alt: 48, doc_ref: 49,
};

const R_COMB: Record<string, number> = {
  header: 1, bfast_milk: 2, bfast_juice: 3, bfast_fruit: 5,
  bfast_entree_cc: 7, bfast_entree_ac: 8, bfast_cereal: 10,
  bfast_starch_cc: 12, bfast_starch_ac: 13,
  alt_cereal_alt: 15, bfast_starch_alt_cc: 17, bfast_starch_alt_ac: 18,
  lunch_juice: 19, lunch_soup: 21, lunch_crackers: 22,
  lunch_entree_cc: 24, lunch_entree_ac: 25, lunch_starch_cc: 26, lunch_starch_ac: 27,
  lunch_veg_cc: 29, lunch_veg_ac: 30, lunch_adt: 32, lunch_dessert: 33,
  lunch_alt_entree: 35, lunch_alt_starch: 36, lunch_alt_veg_ac: 37, lunch_alt_veg_cc: 38,
  supper_juice: 39, supper_entree: 41, supper_starch: 43, supper_starch2: 44,
  supper_veg: 46, supper_veg2: 47, supper_adt: 49, supper_dessert_ac: 51,
  supper_alt_entree: 53, supper_alt_starch: 55, supper_fruit_alt: 57, doc_ref: 58,
};

type SheetData = (string | null)[][];

function makeSheet(totalRows: number): SheetData {
  const sheet: SheetData = [];
  for (let i = 0; i < totalRows; i++) sheet.push(new Array(8).fill(null));
  return sheet;
}

function wc(sheet: SheetData, row: number, col: number, value: string | null | undefined): void {
  if (!value) return;
  sheet[row - 1][col - 1] = value;
}

function writeHeader(sheet: SheetData, weekNum: number, days: number[]): void {
  wc(sheet, 1, 1, `WEEK ${weekNum}`);
  for (const day of days) {
    const dow = (day - 1) % 7;
    wc(sheet, 1, dow + 2, `${day}  ${DAY_NAMES[dow]}`);
  }
}

function writeSectionLabels(sheet: SheetData, merges: [number, number, string][]): void {
  for (const [startRow, , label] of merges) {
    wc(sheet, startRow, 1, label);
  }
}

const MERGES_CC: [number, number, string][] = [
  [2, 13, 'Breakfast'], [14, 17, 'Alt.'], [18, 30, 'Lunch'],
  [31, 34, 'Lunch - Alternate'], [35, 47, 'Supper'], [48, 54, 'Supper - Alternate'],
];

const MERGES_AC: [number, number, string][] = [
  [2, 12, 'Breakfast'], [13, 16, 'Alt.'], [17, 27, 'Lunch'],
  [28, 32, 'Lunch - Alternate'], [33, 42, 'Supper'], [43, 49, 'Supper - Alternate'],
];

const MERGES_COMB: [number, number, string][] = [
  [2, 14, 'Breakfast'], [15, 18, 'Alt.'], [19, 33, 'Lunch'],
  [34, 38, 'Lunch - Alternate'], [39, 51, 'Supper'], [52, 58, 'Supper - Alternate'],
];

function writeCcSsWeek(sheet: SheetData, weekNum: number, days: number[], grid: Grid, items: Items, regLookup: Record<string, string>, cycleEvents: CycleEvents): void {
  const R = R_CC;
  writeHeader(sheet, weekNum, days);
  writeSectionLabels(sheet, MERGES_CC);

  for (const day of days) {
    const dow = (day - 1) % 7;
    const col = dow + 2;
    const b = grid[day].breakfast;
    const l = grid[day].lunch;
    const s = grid[day].supper;
    const week = Math.floor((day - 1) / 7) + 1;
    const chef = getChef(week, dow, cycleEvents);

    wc(sheet, R.bfast_milk, col, 'Milk');
    wc(sheet, R.bfast_juice, col, n(b.breakfast_juice?.cc, items));
    wc(sheet, R.bfast_fruit, col, n(b.breakfast_fruit?.cc, items));
    wc(sheet, R.bfast_entree, col, n(b.breakfast_entree?.cc, items));
    wc(sheet, R.bfast_cereal_hot, col, n(b.breakfast_cereal_hot?.cc, items));
    wc(sheet, R.bfast_starch, col, n(b.breakfast_starch?.cc, items));
    wc(sheet, R.alt_cereal_cold, col, n(b.breakfast_cereal_cold_alt?.cc, items));
    wc(sheet, R.bfast_starch_alt, col, n(b.breakfast_starch_alt?.cc, items));

    wc(sheet, R.lunch_juice, col, n(l.lunch_juice?.cc, items));
    wc(sheet, R.lunch_soup, col, reg(l.lunch_soup?.cc, items, regLookup));
    wc(sheet, R.lunch_crackers, col, 'Crackers');

    if (chef === 'lunch') {
      wc(sheet, R.lunch_entree, col, 'Chef Special Hot or Cold Entree');
      wc(sheet, R.lunch_starch, col, 'Chef Special Hot or Cold Grain');
      wc(sheet, R.lunch_veg, col, 'Chef Special Hot or Cold Vegetables');
      wc(sheet, R.lunch_adt, col, 'Chef Special or Asst. Dessert');
    } else {
      wc(sheet, R.lunch_entree, col, n(l.lunch_entree?.cc, items));
      wc(sheet, R.lunch_starch, col, n(l.lunch_starch?.cc, items));
      wc(sheet, R.lunch_veg, col, n(l.lunch_veg?.cc, items));
      wc(sheet, R.lunch_adt, col, 'Assorted Dessert Tray');
    }
    wc(sheet, R.lunch_dessert, col, n(l.lunch_dessert?.cc, items));
    wc(sheet, R.lunch_alt_entree, col, reg(l.lunch_entree_alt?.cc, items, regLookup, true));
    wc(sheet, R.lunch_alt_starch, col, n(l.lunch_starch_alt?.cc, items));
    wc(sheet, R.lunch_alt_veg, col, n(l.lunch_veg_alt?.cc, items));

    wc(sheet, R.supper_juice, col, n(s.supper_juice?.cc, items));
    if (chef === 'supper') {
      wc(sheet, R.supper_entree, col, 'Chef Special Hot or Cold Entree');
      wc(sheet, R.supper_veg, col, 'Chef Special Hot or Cold Vegetables');
    } else {
      wc(sheet, R.supper_entree, col, n(s.supper_entree?.cc, items));
      wc(sheet, R.supper_starch, col, n(s.supper_starch?.cc, items));
      wc(sheet, R.supper_starch2, col, n(s.supper_starch2?.cc, items));
      wc(sheet, R.supper_veg, col, n(s.supper_veg?.cc, items));
      wc(sheet, R.supper_veg2, col, n(s.supper_veg2?.cc, items));
    }
    wc(sheet, R.supper_adt, col, 'Assorted Dessert Tray');

    const ccDes = s.supper_dessert?.cc;
    const ssDes = s.supper_dessert?.ss;
    if (ccDes && isCcOnly(ccDes, items)) {
      wc(sheet, R.supper_dessert, col, `CC: ${n(ccDes, items)}`);
      wc(sheet, R.supper_dessert_ss, col, `SS: ${n(ssDes, items)}`);
    } else {
      wc(sheet, R.supper_dessert, col, n(ccDes, items));
    }

    wc(sheet, R.supper_alt_entree, col, reg(s.supper_entree_alt?.cc, items, regLookup, true));
    wc(sheet, R.supper_alt_starch, col, n(s.supper_starch_alt?.cc, items));
    wc(sheet, R.supper_fruit_alt, col, n(s.supper_fruit_alt?.cc, items));
  }
}

function writeAcWeek(sheet: SheetData, weekNum: number, days: number[], grid: Grid, items: Items, regLookup: Record<string, string>, cycleEvents: CycleEvents): void {
  const R = R_AC;
  writeHeader(sheet, weekNum, days);
  writeSectionLabels(sheet, MERGES_AC);

  for (const day of days) {
    const dow = (day - 1) % 7;
    const col = dow + 2;
    const b = grid[day].breakfast;
    const l = grid[day].lunch;
    const s = grid[day].supper;
    const week = Math.floor((day - 1) / 7) + 1;
    const chef = getChef(week, dow, cycleEvents);

    wc(sheet, R.bfast_milk, col, 'Milk');
    wc(sheet, R.bfast_fruit, col, n(b.breakfast_fruit?.ac, items));
    wc(sheet, R.bfast_entree, col, n(b.breakfast_entree?.ac, items));
    wc(sheet, R.bfast_cereal, col, n(b.breakfast_cereal_hot?.ac, items));
    wc(sheet, R.bfast_starch, col, n(b.breakfast_starch?.ac, items));
    wc(sheet, R.alt_cereal_alt, col, n(b.breakfast_cereal_cold_alt?.ac, items));
    wc(sheet, R.bfast_starch_alt, col, n(b.breakfast_starch_alt?.ac, items));

    wc(sheet, R.lunch_soup, col, reg(l.lunch_soup?.ac, items, regLookup));
    wc(sheet, R.lunch_crackers, col, 'Crackers');

    if (chef === 'lunch') {
      wc(sheet, R.lunch_entree, col, 'Chef Special Hot or Cold Entree');
      wc(sheet, R.lunch_starch, col, 'Chef Special Hot or Cold Grain');
      wc(sheet, R.lunch_veg, col, 'Chef Special Hot or Cold Vegetables');
      wc(sheet, R.lunch_dessert, col, 'Chef Special or Asst. Dessert');
    } else {
      wc(sheet, R.lunch_entree, col, n(l.lunch_entree?.ac, items));
      wc(sheet, R.lunch_starch, col, n(l.lunch_starch?.ac, items));
      wc(sheet, R.lunch_veg, col, n(l.lunch_veg?.ac, items));
      wc(sheet, R.lunch_dessert, col, n(l.lunch_dessert?.ac, items));
    }

    wc(sheet, R.lunch_alt_entree, col, reg(l.lunch_entree_alt?.ac, items, regLookup, true));
    wc(sheet, R.lunch_alt_starch, col, n(l.lunch_starch_alt?.ac, items));
    wc(sheet, R.lunch_alt_veg, col, n(l.lunch_veg_alt?.ac, items));

    if (chef === 'supper') {
      wc(sheet, R.supper_entree, col, 'Chef Special Hot or Cold Entree');
      wc(sheet, R.supper_veg, col, 'Chef Special Hot or Cold Vegetables');
    } else {
      wc(sheet, R.supper_entree, col, n(s.supper_entree?.ac, items));
      wc(sheet, R.supper_starch, col, n(s.supper_starch?.ac, items));
      wc(sheet, R.supper_starch2, col, n(s.supper_starch2?.ac, items));
      wc(sheet, R.supper_veg, col, n(s.supper_veg?.ac, items));
      wc(sheet, R.supper_veg2, col, n(s.supper_veg2?.ac, items));
    }
    wc(sheet, R.supper_dessert, col, n(s.supper_dessert?.ac, items));

    wc(sheet, R.supper_alt_entree, col, reg(s.supper_entree_alt?.ac, items, regLookup, true));
    wc(sheet, R.supper_alt_starch, col, n(s.supper_starch_alt?.ac, items));
    wc(sheet, R.supper_fruit_alt, col, n(s.supper_dessert_alt?.ac, items));
  }
}

function writeCombinedWeek(sheet: SheetData, weekNum: number, days: number[], grid: Grid, items: Items, regLookup: Record<string, string>, cycleEvents: CycleEvents): void {
  const R = R_COMB;
  writeHeader(sheet, weekNum, days);
  writeSectionLabels(sheet, MERGES_COMB);

  for (const day of days) {
    const dow = (day - 1) % 7;
    const col = dow + 2;
    const b = grid[day].breakfast;
    const l = grid[day].lunch;
    const s = grid[day].supper;
    const week = Math.floor((day - 1) / 7) + 1;
    const chef = getChef(week, dow, cycleEvents);

    wc(sheet, R.bfast_milk, col, 'Milk');
    wc(sheet, R.bfast_juice, col, n(b.breakfast_juice?.cc, items));
    wc(sheet, R.bfast_fruit, col, n(b.breakfast_fruit?.cc, items));

    const ccBent = b.breakfast_entree?.cc;
    const acBent = b.breakfast_entree?.ac;
    if (ccBent === acBent) {
      wc(sheet, R.bfast_entree_cc, col, n(ccBent, items));
    } else {
      wc(sheet, R.bfast_entree_cc, col, ccBent ? `CC: ${n(ccBent, items)}` : '');
      wc(sheet, R.bfast_entree_ac, col, acBent ? `AC: ${n(acBent, items)}` : '');
    }

    wc(sheet, R.bfast_cereal, col, comb(b.breakfast_cereal_hot?.cc, b.breakfast_cereal_hot?.ac, items, regLookup, ' / '));

    const ccBst = b.breakfast_starch?.cc;
    const acBst = b.breakfast_starch?.ac;
    if (ccBst === acBst) {
      wc(sheet, R.bfast_starch_cc, col, n(ccBst, items));
    } else {
      wc(sheet, R.bfast_starch_cc, col, ccBst ? `CC: ${n(ccBst, items)}` : '');
      wc(sheet, R.bfast_starch_ac, col, acBst ? `AC: ${n(acBst, items)}` : '');
    }

    wc(sheet, R.alt_cereal_alt, col, comb(b.breakfast_cereal_cold_alt?.cc, b.breakfast_cereal_cold_alt?.ac, items, regLookup, ' / '));

    const ccBsa = b.breakfast_starch_alt?.cc;
    const acBsa = b.breakfast_starch_alt?.ac;
    if (ccBsa === acBsa) {
      wc(sheet, R.bfast_starch_alt_cc, col, n(ccBsa, items));
    } else {
      wc(sheet, R.bfast_starch_alt_cc, col, ccBsa ? `CC: ${n(ccBsa, items)}` : '');
      wc(sheet, R.bfast_starch_alt_ac, col, acBsa ? `AC: ${n(acBsa, items)}` : '');
    }

    wc(sheet, R.lunch_juice, col, n(l.lunch_juice?.cc, items));
    wc(sheet, R.lunch_soup, col, reg(l.lunch_soup?.cc, items, regLookup));
    wc(sheet, R.lunch_crackers, col, 'Crackers');

    if (chef === 'lunch') {
      wc(sheet, R.lunch_entree_cc, col, 'Chef Special Hot or Cold Entree');
      wc(sheet, R.lunch_starch_cc, col, 'Chef Special Hot or Cold Grain');
      wc(sheet, R.lunch_veg_cc, col, 'Chef Special Hot or Cold Vegetables');
      wc(sheet, R.lunch_adt, col, 'CC: Chef Special or Asst. Dessert');
    } else {
      const ccLe = l.lunch_entree?.cc; const acLe = l.lunch_entree?.ac;
      if (ccLe === acLe) { wc(sheet, R.lunch_entree_cc, col, n(ccLe, items)); }
      else { wc(sheet, R.lunch_entree_cc, col, ccLe ? `CC: ${n(ccLe, items)}` : ''); wc(sheet, R.lunch_entree_ac, col, acLe ? `AC: ${n(acLe, items)}` : ''); }

      const ccLs = l.lunch_starch?.cc; const acLs = l.lunch_starch?.ac;
      if (ccLs === acLs) { wc(sheet, R.lunch_starch_cc, col, n(ccLs, items)); }
      else { wc(sheet, R.lunch_starch_cc, col, ccLs ? `CC: ${n(ccLs, items)}` : ''); wc(sheet, R.lunch_starch_ac, col, acLs ? `AC: ${n(acLs, items)}` : ''); }

      const ccLv = l.lunch_veg?.cc; const acLv = l.lunch_veg?.ac;
      if (ccLv === acLv) { wc(sheet, R.lunch_veg_cc, col, n(ccLv, items)); }
      else { wc(sheet, R.lunch_veg_cc, col, ccLv ? `CC: ${n(ccLv, items)}` : ''); wc(sheet, R.lunch_veg_ac, col, acLv ? `AC: ${n(acLv, items)}` : ''); }

      wc(sheet, R.lunch_adt, col, 'CC: Assorted Dessert Tray');
    }
    wc(sheet, R.lunch_dessert, col, n(l.lunch_dessert?.cc, items));

    const ccLae = l.lunch_entree_alt?.cc; const acLae = l.lunch_entree_alt?.ac;
    wc(sheet, R.lunch_alt_entree, col, comb(ccLae, acLae, items, regLookup, '\n', true));
    wc(sheet, R.lunch_alt_starch, col, n(l.lunch_starch_alt?.cc, items));
    const ccLav = l.lunch_veg_alt?.cc; const acLav = l.lunch_veg_alt?.ac;
    if (ccLav === acLav) { wc(sheet, R.lunch_alt_veg_cc, col, n(ccLav, items)); }
    else { wc(sheet, R.lunch_alt_veg_ac, col, acLav ? `AC: ${n(acLav, items)}` : ''); wc(sheet, R.lunch_alt_veg_cc, col, n(ccLav, items)); }

    wc(sheet, R.supper_juice, col, n(s.supper_juice?.cc, items));
    if (chef === 'supper') {
      wc(sheet, R.supper_entree, col, 'Chef Special Hot or Cold Entree');
      wc(sheet, R.supper_veg, col, 'Chef Special Hot or Cold Vegetables');
      wc(sheet, R.supper_adt, col, 'CC: Assorted Dessert Tray');
    } else {
      wc(sheet, R.supper_entree, col, n(s.supper_entree?.cc, items));
      wc(sheet, R.supper_starch, col, comb(s.supper_starch?.cc, s.supper_starch?.ac, items, regLookup));
      const ccS2 = s.supper_starch2?.cc; const acS2 = s.supper_starch2?.ac;
      if (ccS2 === acS2) { wc(sheet, R.supper_starch2, col, n(ccS2, items)); }
      else if (ccS2 && !acS2) { wc(sheet, R.supper_starch2, col, `CC: ${n(ccS2, items)}`); }
      else { wc(sheet, R.supper_starch2, col, comb(ccS2, acS2, items, regLookup)); }
      wc(sheet, R.supper_veg, col, n(s.supper_veg?.cc, items));
      wc(sheet, R.supper_veg2, col, n(s.supper_veg2?.cc, items));

      const ccDes = s.supper_dessert?.cc;
      let adtText = 'CC: Assorted Dessert Tray';
      if (ccDes && isCcOnly(ccDes, items)) adtText = `CC: Assorted Dessert Tray\nCC: ${n(ccDes, items)}`;
      wc(sheet, R.supper_adt, col, adtText);
    }
    wc(sheet, R.supper_dessert_ac, col, n(s.supper_dessert?.ac, items));
    wc(sheet, R.supper_alt_entree, col, comb(s.supper_entree_alt?.cc, s.supper_entree_alt?.ac, items, regLookup, '\n', true));
    wc(sheet, R.supper_alt_starch, col, comb(s.supper_starch_alt?.cc, s.supper_starch_alt?.ac, items, regLookup));
    wc(sheet, R.supper_fruit_alt, col, n(s.supper_fruit_alt?.cc, items));
  }
}

function sheetDataToXlsx(data: SheetData, colWidths: number[]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = colWidths.map(w => ({ wch: w }));
  return ws;
}

function buildWorkbook(
  grid: Grid, items: Items, regLookup: Record<string, string>,
  cycleEvents: CycleEvents, mode: ViewMode
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const totalRows = mode === 'cc_ss' ? 54 : mode === 'ac' ? 49 : 58;
  const colWidths = [22, 24, 24, 24, 24, 24, 24, 24];

  for (let week = 1; week <= 4; week++) {
    const days = Array.from({ length: 7 }, (_, i) => (week - 1) * 7 + i + 1);
    const sheet = makeSheet(totalRows);

    if (mode === 'cc_ss') writeCcSsWeek(sheet, week, days, grid, items, regLookup, cycleEvents);
    else if (mode === 'ac') writeAcWeek(sheet, week, days, grid, items, regLookup, cycleEvents);
    else writeCombinedWeek(sheet, week, days, grid, items, regLookup, cycleEvents);

    const ws = sheetDataToXlsx(sheet, colWidths);
    XLSX.utils.book_append_sheet(wb, ws, `Week ${week}`);
  }

  return wb;
}

export function exportExcel(grid: Grid, items: Items, variants: Variants, cycleEvents: CycleEvents, seed: number, mode: ViewMode): void {
  const regLookup = buildRegionalLookup(variants, items);
  const wb = buildWorkbook(grid, items, regLookup, cycleEvents, mode);

  const suffix = mode === 'cc_ss' ? 'CC_SS' : mode === 'ac' ? 'AC' : 'Combined';
  XLSX.writeFile(wb, `NH_Menu_${suffix}_Seed${seed}.xlsx`);
}

export function exportAllExcel(grid: Grid, items: Items, variants: Variants, cycleEvents: CycleEvents, seed: number): void {
  const regLookup = buildRegionalLookup(variants, items);

  for (const mode of ['cc_ss', 'ac', 'combined'] as ViewMode[]) {
    const wb = buildWorkbook(grid, items, regLookup, cycleEvents, mode);
    const suffix = mode === 'cc_ss' ? 'CC_SS' : mode === 'ac' ? 'AC' : 'Combined';
    XLSX.writeFile(wb, `NH_Menu_${suffix}_Seed${seed}.xlsx`);
  }
}
