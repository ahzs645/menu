import { useMemo } from 'react';
import { motion } from 'framer-motion';
import type { Grid, Items, CycleEvents, ViewMode } from '../engine/types';

interface MenuTableProps {
  grid: Grid;
  items: Items;
  cycleEvents: CycleEvents;
  viewMode: ViewMode;
  selectedWeek: number;
  onWeekChange: (week: number) => void;
}

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function n(itemId: string | null | undefined, items: Items): string {
  if (!itemId) return '';
  return items[itemId]?.name ?? '';
}

function getChef(week: number, dow: number, cycleEvents: CycleEvents): string | null {
  for (const meal of ['lunch', 'supper']) {
    const key = `${week}-${dow}-${meal}`;
    if (cycleEvents[key]?.event_type === 'chef_special') return meal;
  }
  return null;
}

interface RowDef {
  section?: string;
  label: string;
  slot: string;
  meal: 'breakfast' | 'lunch' | 'supper';
  stream: string;
  fixed?: string;
  chefMeal?: string;
  chefText?: string;
}

function getRowDefs(viewMode: ViewMode): RowDef[] {
  const s = viewMode === 'ac' ? 'ac' : 'cc';
  const rows: RowDef[] = [
    // Breakfast
    { section: 'Breakfast', label: 'Milk', slot: 'breakfast_milk', meal: 'breakfast', stream: s, fixed: 'Milk' },
    ...(viewMode !== 'ac' ? [{ label: 'Juice', slot: 'breakfast_juice', meal: 'breakfast' as const, stream: s }] : []),
    { label: 'Fruit', slot: 'breakfast_fruit', meal: 'breakfast', stream: s },
    { label: 'Entree', slot: 'breakfast_entree', meal: 'breakfast', stream: s },
    ...(viewMode === 'combined' ? [{ label: 'Entree (AC)', slot: 'breakfast_entree', meal: 'breakfast' as const, stream: 'ac' }] : []),
    { label: 'Hot Cereal', slot: 'breakfast_cereal_hot', meal: 'breakfast', stream: s },
    { label: 'Starch', slot: 'breakfast_starch', meal: 'breakfast', stream: s },
    ...(viewMode === 'combined' ? [{ label: 'Starch (AC)', slot: 'breakfast_starch', meal: 'breakfast' as const, stream: 'ac' }] : []),
    // Alt
    { section: 'Alt', label: 'Cold Cereal', slot: 'breakfast_cereal_cold_alt', meal: 'breakfast', stream: s },
    { label: 'Alt Starch', slot: 'breakfast_starch_alt', meal: 'breakfast', stream: s },
    // Lunch
    { section: 'Lunch', label: '', slot: '', meal: 'lunch', stream: s },
    ...(viewMode !== 'ac' ? [{ label: 'Juice', slot: 'lunch_juice', meal: 'lunch' as const, stream: s }] : []),
    { label: 'Soup', slot: 'lunch_soup', meal: 'lunch', stream: s },
    { label: 'Crackers', slot: 'lunch_crackers', meal: 'lunch', stream: s, fixed: 'Crackers' },
    { label: 'Entree', slot: 'lunch_entree', meal: 'lunch', stream: s, chefMeal: 'lunch', chefText: 'Chef Special Hot or Cold Entree' },
    ...(viewMode === 'combined' ? [{ label: 'Entree (AC)', slot: 'lunch_entree', meal: 'lunch' as const, stream: 'ac', chefMeal: 'lunch', chefText: 'Chef Special Hot or Cold Entree' }] : []),
    { label: 'Starch', slot: 'lunch_starch', meal: 'lunch', stream: s, chefMeal: 'lunch', chefText: 'Chef Special Hot or Cold Grain' },
    ...(viewMode === 'combined' ? [{ label: 'Starch (AC)', slot: 'lunch_starch', meal: 'lunch' as const, stream: 'ac' }] : []),
    { label: 'Vegetable', slot: 'lunch_veg', meal: 'lunch', stream: s, chefMeal: 'lunch', chefText: 'Chef Special Hot or Cold Vegetables' },
    ...(viewMode !== 'ac' ? [{ label: 'Dessert Tray', slot: '', meal: 'lunch' as const, stream: s, fixed: 'Assorted Dessert Tray' }] : []),
    { label: 'Dessert', slot: 'lunch_dessert', meal: 'lunch', stream: s },
    // Lunch Alt
    { section: 'Lunch - Alternate', label: '', slot: '', meal: 'lunch', stream: s },
    { label: 'Alt Entree', slot: 'lunch_entree_alt', meal: 'lunch', stream: s },
    { label: 'Alt Starch', slot: 'lunch_starch_alt', meal: 'lunch', stream: s },
    { label: 'Alt Veg', slot: 'lunch_veg_alt', meal: 'lunch', stream: s },
    // Supper
    { section: 'Supper', label: '', slot: '', meal: 'supper', stream: s },
    ...(viewMode !== 'ac' ? [{ label: 'Juice', slot: 'supper_juice', meal: 'supper' as const, stream: s }] : []),
    { label: 'Entree', slot: 'supper_entree', meal: 'supper', stream: s, chefMeal: 'supper', chefText: 'Chef Special Hot or Cold Entree' },
    { label: 'Starch', slot: 'supper_starch', meal: 'supper', stream: s },
    { label: 'Starch 2', slot: 'supper_starch2', meal: 'supper', stream: s },
    { label: 'Vegetable', slot: 'supper_veg', meal: 'supper', stream: s, chefMeal: 'supper', chefText: 'Chef Special Hot or Cold Vegetables' },
    { label: 'Veg 2', slot: 'supper_veg2', meal: 'supper', stream: s },
    ...(viewMode !== 'ac' ? [{ label: 'Dessert Tray', slot: '', meal: 'supper' as const, stream: s, fixed: 'Assorted Dessert Tray' }] : []),
    { label: 'Dessert', slot: 'supper_dessert', meal: 'supper', stream: viewMode === 'ac' ? 'ac' : s },
    // Supper Alt
    { section: 'Supper - Alternate', label: '', slot: '', meal: 'supper', stream: s },
    { label: 'Alt Entree', slot: 'supper_entree_alt', meal: 'supper', stream: s },
    { label: 'Alt Starch', slot: 'supper_starch_alt', meal: 'supper', stream: s },
    { label: 'Fruit Alt', slot: 'supper_fruit_alt', meal: 'supper', stream: s },
  ];

  return rows.filter(r => r.section || r.label);
}

function getCellValue(
  row: RowDef, day: number, grid: Grid, items: Items, cycleEvents: CycleEvents
): string {
  if (row.fixed) return row.fixed;
  if (!row.slot) return '';

  const week = Math.floor((day - 1) / 7) + 1;
  const dow = (day - 1) % 7;
  const chef = getChef(week, dow, cycleEvents);

  if (row.chefMeal && chef === row.chefMeal && row.chefText) {
    return row.chefText;
  }

  const mealData = grid[day]?.[row.meal];
  if (!mealData) return '';
  const slotData = mealData[row.slot];
  if (!slotData) return '';
  const itemId = slotData[row.stream];
  return n(itemId, items);
}

const SECTION_COLORS: Record<string, { bg: string; color: string }> = {
  'Breakfast': { bg: '#FEF9C3', color: '#92400E' },
  'Alt': { bg: '#F0F0F0', color: '#525252' },
  'Lunch': { bg: '#D1FADF', color: '#065F46' },
  'Lunch - Alternate': { bg: '#F0F0F0', color: '#525252' },
  'Supper': { bg: '#E0EAFF', color: '#1E40AF' },
  'Supper - Alternate': { bg: '#F0F0F0', color: '#525252' },
};

export function MenuTable({ grid, items, cycleEvents, viewMode, selectedWeek, onWeekChange }: MenuTableProps) {
  const rowDefs = useMemo(() => getRowDefs(viewMode), [viewMode]);
  const days = useMemo(() =>
    Array.from({ length: 7 }, (_, i) => (selectedWeek - 1) * 7 + i + 1),
    [selectedWeek]
  );

  return (
    <div style={styles.container}>
      {/* Header bar */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <h2 style={styles.title}>
            {viewMode === 'cc_ss' ? 'Complex Care / Small Site' : viewMode === 'ac' ? 'Acute Care' : 'Combined CC + AC'}
          </h2>
          <span style={styles.subtitle}>28-Day Rotating Menu</span>
        </div>

        {/* Week tabs */}
        <div style={styles.weekTabs}>
          {[1, 2, 3, 4].map((week) => (
            <button
              key={week}
              onClick={() => onWeekChange(week)}
              style={{
                ...styles.weekTab,
                ...(selectedWeek === week ? styles.weekTabActive : {}),
              }}
            >
              Week {week}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div style={styles.tableWrap}>
        <motion.table
          key={`${viewMode}-${selectedWeek}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          style={styles.table}
        >
          <thead>
            <tr>
              <th style={{ ...styles.th, ...styles.thSlot }}>Slot</th>
              {days.map((day, i) => {
                const dow = (day - 1) % 7;
                const isFriday = dow === 4;
                return (
                  <th key={day} style={{ ...styles.th, ...(isFriday ? styles.thFriday : {}) }}>
                    <div style={styles.dayHeader}>
                      <span style={styles.dayName}>{DAY_NAMES[i]}</span>
                      <span style={styles.dayNum}>Day {day}</span>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rowDefs.map((row, ri) => {
              if (row.section) {
                const colors = SECTION_COLORS[row.section] || { bg: '#F0F0F0', color: '#333' };
                return (
                  <tr key={`section-${ri}`}>
                    <td
                      colSpan={8}
                      style={{
                        ...styles.sectionRow,
                        background: colors.bg,
                        color: colors.color,
                      }}
                    >
                      {row.section}
                    </td>
                  </tr>
                );
              }

              if (!row.label) return null;

              return (
                <tr key={ri} style={ri % 2 === 0 ? styles.evenRow : undefined}>
                  <td style={styles.tdLabel}>{row.label}</td>
                  {days.map((day) => {
                    const val = getCellValue(row, day, grid, items, cycleEvents);
                    const isChef = val.includes('Chef Special');
                    return (
                      <td
                        key={day}
                        style={{
                          ...styles.td,
                          ...(isChef ? styles.tdChef : {}),
                        }}
                        title={val}
                      >
                        {val}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </motion.table>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 20px',
    borderBottom: '1px solid var(--border-light)',
    background: 'var(--bg-primary)',
    flexShrink: 0,
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '12px',
  },
  title: {
    fontSize: '16px',
    fontWeight: 600,
    color: 'var(--font-primary)',
    margin: 0,
  },
  subtitle: {
    fontSize: '13px',
    color: 'var(--font-secondary)',
  },
  weekTabs: {
    display: 'flex',
    gap: '2px',
    background: 'var(--bg-quaternary)',
    borderRadius: 'var(--radius-sm)',
    padding: '2px',
  },
  weekTab: {
    padding: '4px 12px',
    border: 'none',
    borderRadius: 'var(--radius-xs)',
    fontSize: '13px',
    fontWeight: 500,
    cursor: 'pointer',
    background: 'transparent',
    color: 'var(--font-secondary)',
    transition: 'all 150ms',
    fontFamily: 'var(--font-family)',
  },
  weekTabActive: {
    background: 'var(--bg-primary)',
    color: 'var(--font-primary)',
    boxShadow: 'var(--shadow-light)',
  },
  tableWrap: {
    flex: 1,
    overflow: 'auto',
    background: 'var(--bg-primary)',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '12.5px',
    tableLayout: 'fixed' as const,
  },
  th: {
    position: 'sticky' as const,
    top: 0,
    background: 'var(--bg-secondary)',
    borderBottom: '2px solid var(--border-medium)',
    padding: '8px 8px',
    textAlign: 'left' as const,
    fontWeight: 600,
    fontSize: '12px',
    color: 'var(--font-secondary)',
    zIndex: 10,
    whiteSpace: 'nowrap' as const,
  },
  thSlot: {
    width: '110px',
    minWidth: '110px',
    position: 'sticky' as const,
    left: 0,
    zIndex: 11,
    borderRight: '1px solid var(--border-medium)',
  },
  thFriday: {
    background: 'var(--blue-1)',
  },
  dayHeader: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1px',
  },
  dayName: {
    fontWeight: 600,
    color: 'var(--font-primary)',
    fontSize: '12px',
  },
  dayNum: {
    fontWeight: 400,
    color: 'var(--font-tertiary)',
    fontSize: '10px',
  },
  sectionRow: {
    padding: '6px 10px',
    fontWeight: 600,
    fontSize: '11px',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
    borderBottom: '1px solid var(--border-light)',
  },
  evenRow: {
    background: 'var(--bg-transparent-light)',
  },
  tdLabel: {
    padding: '5px 8px',
    fontWeight: 500,
    color: 'var(--font-secondary)',
    fontSize: '11.5px',
    borderRight: '1px solid var(--border-light)',
    borderBottom: '1px solid var(--border-light)',
    position: 'sticky' as const,
    left: 0,
    background: 'inherit',
    zIndex: 5,
    whiteSpace: 'nowrap' as const,
  },
  td: {
    padding: '4px 6px',
    borderBottom: '1px solid var(--border-light)',
    borderRight: '1px solid rgba(0,0,0,0.03)',
    fontSize: '12px',
    color: 'var(--font-primary)',
    verticalAlign: 'top' as const,
    lineHeight: '1.35',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  tdChef: {
    color: 'var(--blue-7)',
    fontStyle: 'italic' as const,
    fontSize: '11px',
  },
};
