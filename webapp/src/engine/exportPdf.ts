// ============================================================
// NH Menu Generator — PDF Export
// ============================================================

import jsPDF from 'jspdf';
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

function reg(itemId: string | null | undefined, items: Items, regLookup: Record<string, string>): string {
  const name = n(itemId, items);
  if (!name || !itemId) return '';
  const edmId = regLookup[itemId];
  if (edmId) return `Kel: ${name} / Edm: ${n(edmId, items)}`;
  return name;
}

function isCcOnly(itemId: string | null | undefined, items: Items): boolean {
  if (!itemId) return false;
  return !((items[itemId]?.availability ?? '').split('|').includes('ss'));
}

function getChef(week: number, dow: number, cycleEvents: CycleEvents): string | null {
  for (const meal of ['lunch', 'supper']) {
    const key = `${week}-${dow}-${meal}`;
    if (cycleEvents[key]?.event_type === 'chef_special') return meal;
  }
  return null;
}

interface SlotDef { label: string; getter: (day: number, grid: Grid, items: Items, regLookup: Record<string, string>, chef: string | null) => string; }

function getCcSsSlots(stream: 'cc' | 'ss'): SlotDef[] {
  return [
    { label: 'BREAKFAST', getter: () => '' },
    { label: 'Milk', getter: () => 'Milk' },
    { label: 'Juice', getter: (d, g, items) => n(g[d].breakfast.breakfast_juice?.[stream], items) },
    { label: 'Fruit', getter: (d, g, items) => n(g[d].breakfast.breakfast_fruit?.[stream], items) },
    { label: 'Entree', getter: (d, g, items) => n(g[d].breakfast.breakfast_entree?.[stream], items) },
    { label: 'Hot Cereal', getter: (d, g, items) => n(g[d].breakfast.breakfast_cereal_hot?.[stream], items) },
    { label: 'Starch', getter: (d, g, items) => n(g[d].breakfast.breakfast_starch?.[stream], items) },
    { label: 'ALT', getter: () => '' },
    { label: 'Cold Cereal', getter: (d, g, items) => n(g[d].breakfast.breakfast_cereal_cold_alt?.[stream], items) },
    { label: 'Alt Starch', getter: (d, g, items) => n(g[d].breakfast.breakfast_starch_alt?.[stream], items) },
    { label: 'LUNCH', getter: () => '' },
    { label: 'Juice', getter: (d, g, items) => n(g[d].lunch.lunch_juice?.[stream], items) },
    { label: 'Soup', getter: (d, g, items, rl) => reg(g[d].lunch.lunch_soup?.[stream], items, rl) },
    { label: 'Crackers', getter: () => 'Crackers' },
    { label: 'Entree', getter: (d, g, items, _, chef) => chef === 'lunch' ? 'Chef Special' : n(g[d].lunch.lunch_entree?.[stream], items) },
    { label: 'Starch', getter: (d, g, items, _, chef) => chef === 'lunch' ? 'Chef Special' : n(g[d].lunch.lunch_starch?.[stream], items) },
    { label: 'Vegetable', getter: (d, g, items, _, chef) => chef === 'lunch' ? 'Chef Special' : n(g[d].lunch.lunch_veg?.[stream], items) },
    { label: 'Dessert', getter: (d, g, items) => n(g[d].lunch.lunch_dessert?.[stream], items) },
    { label: 'LUNCH ALT', getter: () => '' },
    { label: 'Alt Entree', getter: (d, g, items, rl) => reg(g[d].lunch.lunch_entree_alt?.[stream], items, rl) },
    { label: 'Alt Starch', getter: (d, g, items) => n(g[d].lunch.lunch_starch_alt?.[stream], items) },
    { label: 'Alt Veg', getter: (d, g, items) => n(g[d].lunch.lunch_veg_alt?.[stream], items) },
    { label: 'SUPPER', getter: () => '' },
    { label: 'Juice', getter: (d, g, items) => n(g[d].supper.supper_juice?.[stream], items) },
    { label: 'Entree', getter: (d, g, items, _, chef) => chef === 'supper' ? 'Chef Special' : n(g[d].supper.supper_entree?.[stream], items) },
    { label: 'Starch', getter: (d, g, items) => n(g[d].supper.supper_starch?.[stream], items) },
    { label: 'Starch 2', getter: (d, g, items) => n(g[d].supper.supper_starch2?.[stream], items) },
    { label: 'Vegetable', getter: (d, g, items) => n(g[d].supper.supper_veg?.[stream], items) },
    { label: 'Veg 2', getter: (d, g, items) => n(g[d].supper.supper_veg2?.[stream], items) },
    { label: 'Dessert', getter: (d, g, items) => {
      const ccDes = g[d].supper.supper_dessert?.cc;
      if (stream === 'cc') return n(ccDes, items);
      const ssDes = g[d].supper.supper_dessert?.ss;
      if (ccDes && isCcOnly(ccDes, items)) return n(ssDes, items);
      return n(ccDes, items);
    }},
    { label: 'SUPPER ALT', getter: () => '' },
    { label: 'Alt Entree', getter: (d, g, items, rl) => reg(g[d].supper.supper_entree_alt?.[stream], items, rl) },
    { label: 'Alt Starch', getter: (d, g, items) => n(g[d].supper.supper_starch_alt?.[stream], items) },
    { label: 'Fruit Alt', getter: (d, g, items) => n(g[d].supper.supper_fruit_alt?.[stream], items) },
  ];
}

export function exportPdf(grid: Grid, items: Items, variants: Variants, cycleEvents: CycleEvents, seed: number, mode: ViewMode): void {
  const regLookup = buildRegionalLookup(variants, items);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });

  const slots = getCcSsSlots(mode === 'ac' ? 'cc' : 'cc');

  const pageW = doc.internal.pageSize.getWidth();
  const margin = 8;
  const labelW = 28;
  const dayW = (pageW - margin * 2 - labelW) / 7;
  const rowH = 5.5;
  const headerH = 8;

  for (let week = 1; week <= 4; week++) {
    if (week > 1) doc.addPage();
    const days = Array.from({ length: 7 }, (_, i) => (week - 1) * 7 + i + 1);

    // Title
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    const suffix = mode === 'cc_ss' ? 'CC/SS' : mode === 'ac' ? 'AC' : 'Combined CC+AC';
    doc.text(`NH Menu ${suffix} - Week ${week} (Seed ${seed})`, margin, margin + 4);

    let y = margin + headerH;

    // Day headers
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setFillColor(51, 51, 51);
    doc.rect(margin, y, pageW - margin * 2, rowH, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text('Slot', margin + 1, y + 3.8);
    for (let di = 0; di < 7; di++) {
      const day = days[di];
      const dow = (day - 1) % 7;
      doc.text(`${day} ${DAY_NAMES[dow]}`, margin + labelW + di * dayW + 1, y + 3.8);
    }
    doc.setTextColor(0, 0, 0);
    y += rowH;

    // Rows
    doc.setFontSize(6.5);
    for (let si = 0; si < slots.length; si++) {
      const slot = slots[si];
      const isSection = slot.label === slot.label.toUpperCase() && slot.label.length > 3;

      if (isSection) {
        doc.setFillColor(240, 244, 255);
        doc.rect(margin, y, pageW - margin * 2, rowH, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(68, 76, 231);
        doc.text(slot.label, margin + 1, y + 3.8);
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'normal');
      } else {
        if (si % 2 === 0) {
          doc.setFillColor(252, 252, 252);
          doc.rect(margin, y, pageW - margin * 2, rowH, 'F');
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.text(slot.label, margin + 1, y + 3.8);
        doc.setFontSize(6.5);

        for (let di = 0; di < 7; di++) {
          const day = days[di];
          const week2 = Math.floor((day - 1) / 7) + 1;
          const dow = (day - 1) % 7;
          const chef = getChef(week2, dow, cycleEvents);

          let val = '';
          if (mode === 'ac') {
            val = slot.getter(day, grid, items, regLookup, chef);
            // For AC, get AC stream values - override the getter if needed
            const acVal = getAcValue(slot.label, day, grid, items, regLookup, chef);
            if (acVal !== undefined) val = acVal;
          } else {
            val = slot.getter(day, grid, items, regLookup, chef);
          }

          const x = margin + labelW + di * dayW + 1;
          const maxW = dayW - 2;
          // Truncate if too long
          const truncated = val.length > 35 ? val.substring(0, 33) + '..' : val;
          doc.text(truncated, x, y + 3.8, { maxWidth: maxW });
        }
      }

      // Grid lines
      doc.setDrawColor(232, 232, 232);
      doc.line(margin, y + rowH, pageW - margin, y + rowH);

      y += rowH;
    }
  }

  const suffix = mode === 'cc_ss' ? 'CC_SS' : mode === 'ac' ? 'AC' : 'Combined';
  doc.save(`NH_Menu_${suffix}_Seed${seed}.pdf`);
}

function getAcValue(_label: string, _day: number, _grid: Grid, _items: Items, _regLookup: Record<string, string>, _chef: string | null): string | undefined {
  return undefined;
}
