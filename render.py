# ============================================================
# NH Menu Generator — Render Phase
# ============================================================
# Takes the 28-day grid from generate.py and writes three
# formatted Excel workbooks:
#   1. CC/SS menu  (Complex Care + Small Site)
#   2. AC menu     (Acute Care)
#   3. Combined    (CC+AC for kitchens serving both)
#
# Usage:
#   python render.py
#
# Output files land in OUTPUT_FOLDER (default: "menus/")
# ============================================================

import openpyxl
from openpyxl.styles import Font, Alignment
from pathlib import Path

# ============================================================
# CONFIGURATION
# ============================================================

SEED          = 42
DATABASE_FILE = 'NH_Menu_Database_20260411.xlsx'
OUTPUT_FOLDER = 'menus'

# ============================================================
# SECTION 1: DAY AND WEEK CONSTANTS
# ============================================================

DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday',
             'Friday', 'Saturday', 'Sunday']

# Excel column for each day-of-week within a week sheet
# Col 1 = A = section labels; Cols 2–8 = B–H = Mon–Sun
DOW_COL = {0: 2, 1: 3, 2: 4, 3: 5, 4: 6, 5: 7, 6: 8}


# ============================================================
# SECTION 2: ROW LAYOUT CONSTANTS
# ============================================================
#
# Each format has fixed row positions for every slot.
# Section labels in col A are merged across each section's rows.
#
# CC/SS: 54 rows  |  AC: 49 rows  |  Combined: 58 rows
# ============================================================

# --- CC/SS row positions ---
R_CC = {
    'header':             1,
    # BREAKFAST (col A merged rows 2–13)
    'bfast_milk':         2,   # col A: "Breakfast" (merged)
    'bfast_juice':        3,
    'bfast_fruit':        5,
    'bfast_entree':       7,
    'bfast_cereal_hot':   10,
    'bfast_starch':       12,
    # ALT (col A merged rows 14–17)
    'alt_cereal_cold':    14,  # col A: "Alt." (merged); col B–H: cold cereal
    'bfast_starch_alt':   16,
    # LUNCH (col A merged rows 18–30)
    'lunch_juice':        18,  # col A: "Lunch" (merged); col B–H: juice
    'lunch_soup':         20,
    'lunch_crackers':     21,
    'lunch_entree':       23,
    'lunch_starch':       25,
    'lunch_veg':          27,
    'lunch_adt':          29,
    'lunch_dessert':      30,
    # LUNCH - ALTERNATE (col A merged rows 31–34)
    'lunch_alt_entree':   32,  # col A: "Lunch - Alternate" (merged)
    'lunch_alt_starch':   33,
    'lunch_alt_veg':      34,
    # SUPPER (col A merged rows 35–47)
    'supper_juice':       35,  # col A: "Supper" (merged); col B–H: juice
    'supper_entree':      37,
    'supper_starch':      39,
    'supper_starch2':     40,
    'supper_veg':         42,
    'supper_veg2':        43,
    'supper_adt':         45,
    'supper_dessert':     46,
    'supper_dessert_ss':  47,
    # SUPPER - ALTERNATE (col A merged rows 48–54)
    'supper_alt_entree':  49,  # col A: "Supper - Alternate" (merged)
    'supper_alt_starch':  51,
    'supper_fruit_alt':   53,
    'doc_ref':            54,
}

# Merge ranges for col A labels: (start_row, end_row, label_text)
MERGES_CC = [
    (2,  13, 'Breakfast'),
    (14, 17, 'Alt.'),
    (18, 30, 'Lunch'),
    (31, 34, 'Lunch - Alternate'),
    (35, 47, 'Supper'),
    (48, 54, 'Supper - Alternate'),
]

# --- AC row positions ---
R_AC = {
    'header':             1,
    # BREAKFAST (col A merged rows 2–12)
    'bfast_milk':         2,   # col A: "Breakfast" (merged); no juice row
    'bfast_fruit':        4,
    'bfast_entree':       6,
    'bfast_cereal':       9,   # AC primary (hot on non-flip, cold on flip days)
    'bfast_starch':       11,
    # ALT (col A merged rows 13–16)
    'alt_cereal_alt':     13,  # col A: "Alt." (merged); col B–H: cereal alt
    'bfast_starch_alt':   15,
    # LUNCH (col A merged rows 17–27)
    'lunch_label':        17,  # col A: "Lunch" (merged); no juice
    'lunch_soup':         18,
    'lunch_crackers':     19,
    'lunch_entree':       21,
    'lunch_starch':       23,
    'lunch_veg':          25,
    'lunch_dessert':      27,  # no ADT for AC
    # LUNCH - ALTERNATE (col A merged rows 28–32)
    'lunch_alt_entree':   29,  # col A: "Lunch - Alternate" (merged)
    'lunch_alt_starch':   30,
    'lunch_alt_veg':      31,
    # SUPPER (col A merged rows 33–42)
    'supper_label':       33,  # col A: "Supper" (merged); no juice
    'supper_entree':      34,
    'supper_starch':      36,
    'supper_starch2':     37,  # Bannock only — no Stuffing for AC
    'supper_veg':         39,
    'supper_veg2':        40,
    'supper_dessert':     42,  # no ADT for AC
    # SUPPER - ALTERNATE (col A merged rows 43–49)
    'supper_alt_entree':  44,  # col A: "Supper - Alternate" (merged)
    'supper_alt_starch':  46,
    'supper_fruit_alt':   48,
    'doc_ref':            49,
}

MERGES_AC = [
    (2,  12, 'Breakfast'),
    (13, 16, 'Alt.'),
    (17, 27, 'Lunch'),
    (28, 32, 'Lunch - Alternate'),
    (33, 42, 'Supper'),
    (43, 49, 'Supper - Alternate'),
]

# --- Combined CC+AC row positions ---
R_COMB = {
    'header':               1,
    # BREAKFAST (col A merged rows 2–14)
    'bfast_milk':           2,   # col A: "Breakfast" (merged)
    'bfast_juice':          3,   # CC juice only; AC has no breakfast juice
    'bfast_fruit':          5,
    'bfast_entree_cc':      7,
    'bfast_entree_ac':      8,
    'bfast_cereal':         10,  # CC:/AC: in same cell on flip days
    'bfast_starch_cc':      12,
    'bfast_starch_ac':      13,
    # ALT (col A merged rows 15–18)
    'alt_cereal_alt':       15,  # col A: "Alt." (merged); cereal alt same-cell
    'bfast_starch_alt_cc':  17,
    'bfast_starch_alt_ac':  18,
    # LUNCH (col A merged rows 19–33)
    'lunch_juice':          19,  # col A: "Lunch" (merged); CC juice in B–H
    'lunch_soup':           21,
    'lunch_crackers':       22,
    'lunch_entree_cc':      24,
    'lunch_entree_ac':      25,
    'lunch_starch_cc':      26,
    'lunch_starch_ac':      27,
    'lunch_veg_cc':         29,
    'lunch_veg_ac':         30,
    'lunch_adt':            32,  # "CC: Assorted Dessert Tray"
    'lunch_dessert':        33,
    # LUNCH - ALTERNATE (col A merged rows 34–38)
    'lunch_alt_entree':     35,  # col A: "Lunch - Alternate" (merged)
    'lunch_alt_starch':     36,
    'lunch_alt_veg_ac':     37,
    'lunch_alt_veg_cc':     38,
    # SUPPER (col A merged rows 39–51)
    'supper_juice':         39,  # col A: "Supper" (merged); CC juice in B–H
    'supper_entree':        41,
    'supper_starch':        43,
    'supper_starch2':       44,
    'supper_veg':           46,
    'supper_veg2':          47,
    'supper_adt':           49,  # "CC: Assorted Dessert Tray" + cake if premium
    'supper_dessert_ac':    51,  # AC primary dessert (flips by day of week)
    # SUPPER - ALTERNATE (col A merged rows 52–58)
    'supper_alt_entree':    53,  # col A: "Supper - Alternate" (merged)
    'supper_alt_starch':    55,
    'supper_fruit_alt':     57,
    'doc_ref':              58,
}

MERGES_COMB = [
    (2,  14, 'Breakfast'),
    (15, 18, 'Alt.'),
    (19, 33, 'Lunch'),
    (34, 38, 'Lunch - Alternate'),
    (39, 51, 'Supper'),
    (52, 58, 'Supper - Alternate'),
]


# ============================================================
# SECTION 3: HELPER FUNCTIONS
# ============================================================

def n(item_id, items):
    """Returns item name or empty string."""
    if item_id is None:
        return ''
    return items.get(item_id, {}).get('name', '')


def build_regional_lookup(variants, items):
    """
    Builds a reverse lookup: kel_item_id → edm_item_id.
    Used to add 'Kel: X / Edm: Y' display text for regional variants.
    Only includes concepts where both Kel and Edm entries exist in items.
    """
    lookup = {}
    for concept_id, groups in variants.items():
        kel = groups.get('kel')
        edm = groups.get('edm')
        if (kel and edm
                and kel.get('variant_type') == 'regional'
                and kel['item_id'] in items
                and edm['item_id'] in items):
            lookup[kel['item_id']] = edm['item_id']
    return lookup


def reg(item_id, items, reg_lookup, long_form=False):
    """
    Returns item name with regional variant suffix if applicable.
    long_form=True uses 'Kelowna:' / 'Edmonton:' (for alt entree section).
    long_form=False uses 'Kel:' / 'Edm:' (for soup and other slots).
    """
    name = n(item_id, items)
    if not name:
        return ''
    edm_id = reg_lookup.get(item_id)
    if edm_id:
        edm_name = n(edm_id, items)
        if long_form:
            return f'Kelowna: {name}\nEdmonton: {edm_name}'
        return f'Kel: {name}\nEdm: {edm_name}'
    return name


def comb(cc_id, ac_id, items, reg_lookup, sep='\n', long_form=False):
    """
    Returns display text for a combined CC+AC cell.
    Same item → no prefix. Different items → 'CC: X{sep}AC: Y'.
    """
    if cc_id == ac_id:
        return reg(cc_id, items, reg_lookup, long_form)
    cc_name = reg(cc_id, items, reg_lookup, long_form) if cc_id else ''
    ac_name = reg(ac_id, items, reg_lookup, long_form) if ac_id else ''
    if cc_name and ac_name:
        return f'CC: {cc_name}{sep}AC: {ac_name}'
    if cc_name:
        return f'CC: {cc_name}'
    if ac_name:
        return f'AC: {ac_name}'
    return ''


def wc(ws, row, col, value, bold=False):
    """
    Writes a value to a cell with standard formatting.
    Skips None and empty strings.
    """
    if not value:
        return
    cell = ws.cell(row=row, column=col)
    cell.value = value
    cell.alignment = Alignment(wrap_text=True, vertical='top')
    if bold:
        cell.font = Font(bold=True)


def setup_sheet(ws, merges, col_a_width=22, col_day_width=24):
    """
    Sets column widths, row heights, and writes section labels via merged cells.
    """
    ws.column_dimensions['A'].width = col_a_width
    for col_letter in ['B', 'C', 'D', 'E', 'F', 'G', 'H']:
        ws.column_dimensions[col_letter].width = col_day_width

    for start_row, end_row, label in merges:
        if end_row > start_row:
            ws.merge_cells(
                start_row=start_row, start_column=1,
                end_row=end_row,     end_column=1
            )
        cell = ws.cell(row=start_row, column=1)
        cell.value = label
        cell.font = Font(bold=True)
        cell.alignment = Alignment(wrap_text=True, vertical='top', horizontal='left')


def write_header(ws, week_num, days):
    """
    Writes row 1: week label, day headers (with day numbers).
    """
    wc(ws, 1, 1, f'WEEK {week_num}', bold=True)
    for day in days:
        dow = (day - 1) % 7
        col = DOW_COL[dow]
        wc(ws, 1, col, f'{day}  {DAY_NAMES[dow]}', bold=True)


def is_cc_only(item_id, items):
    """True if item is not available to SS (used for SS dessert logic)."""
    avail = (items.get(item_id, {}).get('availability') or '')
    return 'ss' not in avail.split('|')


# ============================================================
# SECTION 4: CC/SS WEEK WRITER
# ============================================================

def write_cc_ss_week(ws, week_num, days, grid, items, reg_lookup, cycle_events):
    """
    Fills one week sheet for the CC/SS workbook.
    """
    R = R_CC

    write_header(ws, week_num, days)

    for day in days:
        dow  = (day - 1) % 7
        col  = DOW_COL[dow]
        b    = grid[day]['breakfast']
        l    = grid[day]['lunch']
        s    = grid[day]['supper']
        week = (day - 1) // 7 + 1
        chef = next((meal for meal in ("lunch","supper") if cycle_events.get((week, dow, meal), {}).get("event_type") == "chef_special"), None)

        # ---- BREAKFAST ----
        wc(ws, R['bfast_milk'],       col, 'Milk')
        wc(ws, R['bfast_juice'],      col, n(b.get('breakfast_juice', {}).get('cc'), items))
        wc(ws, R['bfast_fruit'],      col, n(b.get('breakfast_fruit', {}).get('cc'), items))
        wc(ws, R['bfast_entree'],     col, n(b.get('breakfast_entree', {}).get('cc'), items))
        wc(ws, R['bfast_cereal_hot'], col, n(b.get('breakfast_cereal_hot', {}).get('cc'), items))
        wc(ws, R['bfast_starch'],     col, n(b.get('breakfast_starch', {}).get('cc'), items))
        # Alt row: cereal cold + starch alt
        wc(ws, R['alt_cereal_cold'],  col, n(b.get('breakfast_cereal_cold_alt', {}).get('cc'), items))
        wc(ws, R['bfast_starch_alt'], col, n(b.get('breakfast_starch_alt', {}).get('cc'), items))

        # ---- LUNCH ----
        wc(ws, R['lunch_juice'],    col, n(l.get('lunch_juice', {}).get('cc'), items))
        wc(ws, R['lunch_soup'],     col, reg(l.get('lunch_soup', {}).get('cc'), items, reg_lookup))
        wc(ws, R['lunch_crackers'], col, 'Crackers')

        if chef == 'lunch':
            wc(ws, R['lunch_entree'],  col, 'Chef Special Hot or Cold Entrée')
            wc(ws, R['lunch_starch'],  col, 'Chef Special Hot or Cold Grain')
            wc(ws, R['lunch_veg'],     col, 'Chef Special Hot or Cold Vegetables')
            wc(ws, R['lunch_adt'],     col, 'Chef Special or Asst. Dessert')
        else:
            wc(ws, R['lunch_entree'],  col, n(l.get('lunch_entree', {}).get('cc'), items))
            wc(ws, R['lunch_starch'],  col, n(l.get('lunch_starch', {}).get('cc'), items))
            wc(ws, R['lunch_veg'],     col, n(l.get('lunch_veg', {}).get('cc'), items))
            wc(ws, R['lunch_adt'],     col, 'Assorted Dessert Tray')

        wc(ws, R['lunch_dessert'],    col, n(l.get('lunch_dessert', {}).get('cc'), items))

        # Lunch - Alternate
        wc(ws, R['lunch_alt_entree'], col, reg(l.get('lunch_entree_alt', {}).get('cc'), items, reg_lookup, long_form=True))
        wc(ws, R['lunch_alt_starch'], col, n(l.get('lunch_starch_alt', {}).get('cc'), items))
        wc(ws, R['lunch_alt_veg'],    col, n(l.get('lunch_veg_alt', {}).get('cc'), items))

        # ---- SUPPER ----
        wc(ws, R['supper_juice'],   col, n(s.get('supper_juice', {}).get('cc'), items))

        if chef == 'supper':
            wc(ws, R['supper_entree'], col, 'Chef Special Hot or Cold Entrée')
            wc(ws, R['supper_veg'],    col, 'Chef Special Hot or Cold Vegetables')
        else:
            wc(ws, R['supper_entree'], col, n(s.get('supper_entree', {}).get('cc'), items))
            wc(ws, R['supper_starch'], col, n(s.get('supper_starch', {}).get('cc'), items))
            wc(ws, R['supper_starch2'],col, n(s.get('supper_starch2', {}).get('cc'), items))
            wc(ws, R['supper_veg'],    col, n(s.get('supper_veg', {}).get('cc'), items))
            wc(ws, R['supper_veg2'],   col, n(s.get('supper_veg2', {}).get('cc'), items))

        wc(ws, R['supper_adt'], col, 'Assorted Dessert Tray')

        # Dessert: CC-only items get CC: prefix; SS gets alternative
        cc_des = s.get('supper_dessert', {}).get('cc')
        ss_des = s.get('supper_dessert', {}).get('ss')
        if cc_des and is_cc_only(cc_des, items):
            wc(ws, R['supper_dessert'],    col, f'CC: {n(cc_des, items)}')
            wc(ws, R['supper_dessert_ss'], col, f'SS: {n(ss_des, items)}')
        else:
            wc(ws, R['supper_dessert'], col, n(cc_des, items))

        # Supper - Alternate
        wc(ws, R['supper_alt_entree'], col,
           reg(s.get('supper_entree_alt', {}).get('cc'), items, reg_lookup, long_form=True))
        wc(ws, R['supper_alt_starch'], col, n(s.get('supper_starch_alt', {}).get('cc'), items))
        wc(ws, R['supper_fruit_alt'],  col, n(s.get('supper_fruit_alt', {}).get('cc'), items))


# ============================================================
# SECTION 5: AC WEEK WRITER
# ============================================================

def write_ac_week(ws, week_num, days, grid, items, reg_lookup, cycle_events):
    """
    Fills one week sheet for the AC workbook.
    """
    R = R_AC

    write_header(ws, week_num, days)

    for day in days:
        dow  = (day - 1) % 7
        col  = DOW_COL[dow]
        b    = grid[day]['breakfast']
        l    = grid[day]['lunch']
        s    = grid[day]['supper']
        week = (day - 1) // 7 + 1
        chef = next((meal for meal in ("lunch","supper") if cycle_events.get((week, dow, meal), {}).get("event_type") == "chef_special"), None)

        # ---- BREAKFAST ----
        # AC has no breakfast juice
        wc(ws, R['bfast_milk'],  col, 'Milk')
        wc(ws, R['bfast_fruit'], col, n(b.get('breakfast_fruit', {}).get('ac'), items))
        wc(ws, R['bfast_entree'],col, n(b.get('breakfast_entree', {}).get('ac'), items))
        # AC cereal: primary slot already stores the correct item (hot or cold per flip logic)
        wc(ws, R['bfast_cereal'],    col, n(b.get('breakfast_cereal_hot', {}).get('ac'), items))
        wc(ws, R['bfast_starch'],    col, n(b.get('breakfast_starch', {}).get('ac'), items))
        # Alt row
        wc(ws, R['alt_cereal_alt'],  col, n(b.get('breakfast_cereal_cold_alt', {}).get('ac'), items))
        wc(ws, R['bfast_starch_alt'],col, n(b.get('breakfast_starch_alt', {}).get('ac'), items))

        # ---- LUNCH ----
        # AC has no lunch juice
        wc(ws, R['lunch_soup'],     col, reg(l.get('lunch_soup', {}).get('ac'), items, reg_lookup))
        wc(ws, R['lunch_crackers'], col, 'Crackers')

        if chef == 'lunch':
            wc(ws, R['lunch_entree'], col, 'Chef Special Hot or Cold Entrée')
            wc(ws, R['lunch_starch'], col, 'Chef Special Hot or Cold Grain')
            wc(ws, R['lunch_veg'],    col, 'Chef Special Hot or Cold Vegetables')
            wc(ws, R['lunch_dessert'],col, 'Chef Special or Asst. Dessert')
        else:
            wc(ws, R['lunch_entree'], col, n(l.get('lunch_entree', {}).get('ac'), items))
            wc(ws, R['lunch_starch'], col, n(l.get('lunch_starch', {}).get('ac'), items))
            wc(ws, R['lunch_veg'],    col, n(l.get('lunch_veg', {}).get('ac'), items))
            wc(ws, R['lunch_dessert'],col, n(l.get('lunch_dessert', {}).get('ac'), items))

        # Lunch - Alternate
        wc(ws, R['lunch_alt_entree'], col,
           reg(l.get('lunch_entree_alt', {}).get('ac'), items, reg_lookup, long_form=True))
        wc(ws, R['lunch_alt_starch'], col, n(l.get('lunch_starch_alt', {}).get('ac'), items))
        wc(ws, R['lunch_alt_veg'],    col, n(l.get('lunch_veg_alt', {}).get('ac'), items))

        # ---- SUPPER ----
        # AC has no supper juice
        if chef == 'supper':
            wc(ws, R['supper_entree'], col, 'Chef Special Hot or Cold Entrée')
            wc(ws, R['supper_veg'],    col, 'Chef Special Hot or Cold Vegetables')
        else:
            wc(ws, R['supper_entree'], col, n(s.get('supper_entree', {}).get('ac'), items))
            wc(ws, R['supper_starch'], col, n(s.get('supper_starch', {}).get('ac'), items))
            # AC gets Bannock on Fridays but not Stuffing on Turkey days
            wc(ws, R['supper_starch2'],col, n(s.get('supper_starch2', {}).get('ac'), items))
            wc(ws, R['supper_veg'],    col, n(s.get('supper_veg', {}).get('ac'), items))
            wc(ws, R['supper_veg2'],   col, n(s.get('supper_veg2', {}).get('ac'), items))

        # AC dessert: primary flips by day of week; alternate in Supper-Alternate section
        wc(ws, R['supper_dessert'], col, n(s.get('supper_dessert', {}).get('ac'), items))

        # Supper - Alternate
        wc(ws, R['supper_alt_entree'], col,
           reg(s.get('supper_entree_alt', {}).get('ac'), items, reg_lookup, long_form=True))
        wc(ws, R['supper_alt_starch'], col, n(s.get('supper_starch_alt', {}).get('ac'), items))
        # AC fruit alt: on flip days this is CC's dessert, on non-flip days CC's fruit
        wc(ws, R['supper_fruit_alt'], col,
           n(s.get('supper_dessert_alt', {}).get('ac'), items))


# ============================================================
# SECTION 6: COMBINED CC+AC WEEK WRITER
# ============================================================

def write_combined_week(ws, week_num, days, grid, items, reg_lookup, cycle_events):
    """
    Fills one week sheet for the combined CC+AC workbook.
    Where CC and AC share an item → show once, no prefix.
    Where they differ → 'CC: ...' and 'AC: ...' on separate rows
    (or same cell with separator for cereal and similar items).
    """
    R = R_COMB

    write_header(ws, week_num, days)

    for day in days:
        dow  = (day - 1) % 7
        col  = DOW_COL[dow]
        b    = grid[day]['breakfast']
        l    = grid[day]['lunch']
        s    = grid[day]['supper']
        week = (day - 1) // 7 + 1
        chef = next((meal for meal in ("lunch","supper") if cycle_events.get((week, dow, meal), {}).get("event_type") == "chef_special"), None)

        # ---- BREAKFAST ----
        wc(ws, R['bfast_milk'],  col, 'Milk')
        # CC juice in the juice row (AC has no breakfast juice — kitchen staff know)
        wc(ws, R['bfast_juice'], col, n(b.get('breakfast_juice', {}).get('cc'), items))
        wc(ws, R['bfast_fruit'], col, n(b.get('breakfast_fruit', {}).get('cc'), items))

        # Breakfast entree: CC and AC often differ (some CC-only items)
        cc_bent = b.get('breakfast_entree', {}).get('cc')
        ac_bent = b.get('breakfast_entree', {}).get('ac')
        if cc_bent == ac_bent:
            wc(ws, R['bfast_entree_cc'], col, n(cc_bent, items))
        else:
            wc(ws, R['bfast_entree_cc'], col, f'CC: {n(cc_bent, items)}' if cc_bent else '')
            wc(ws, R['bfast_entree_ac'], col, f'AC: {n(ac_bent, items)}' if ac_bent else '')

        # Cereal: on flip days CC and AC have swapped roles — show in same cell with '/'
        # grid stores CC's hot in breakfast_cereal_hot['cc'] and AC's primary in ['ac']
        cc_chot = b.get('breakfast_cereal_hot', {}).get('cc')
        ac_cpri = b.get('breakfast_cereal_hot', {}).get('ac')
        wc(ws, R['bfast_cereal'], col, comb(cc_chot, ac_cpri, items, reg_lookup, sep=' / '))

        # Breakfast starch: CC gets toast, AC gets English muffin — often different
        cc_bst = b.get('breakfast_starch', {}).get('cc')
        ac_bst = b.get('breakfast_starch', {}).get('ac')
        if cc_bst == ac_bst:
            wc(ws, R['bfast_starch_cc'], col, n(cc_bst, items))
        else:
            wc(ws, R['bfast_starch_cc'], col, f'CC: {n(cc_bst, items)}' if cc_bst else '')
            wc(ws, R['bfast_starch_ac'], col, f'AC: {n(ac_bst, items)}' if ac_bst else '')

        # Alt cereal: same-cell display with '/'
        cc_ccold = b.get('breakfast_cereal_cold_alt', {}).get('cc')
        ac_calt  = b.get('breakfast_cereal_cold_alt', {}).get('ac')
        wc(ws, R['alt_cereal_alt'], col, comb(cc_ccold, ac_calt, items, reg_lookup, sep=' / '))

        # Alt starch
        cc_bsa = b.get('breakfast_starch_alt', {}).get('cc')
        ac_bsa = b.get('breakfast_starch_alt', {}).get('ac')
        if cc_bsa == ac_bsa:
            wc(ws, R['bfast_starch_alt_cc'], col, n(cc_bsa, items))
        else:
            wc(ws, R['bfast_starch_alt_cc'], col, f'CC: {n(cc_bsa, items)}' if cc_bsa else '')
            wc(ws, R['bfast_starch_alt_ac'], col, f'AC: {n(ac_bsa, items)}' if ac_bsa else '')

        # ---- LUNCH ----
        # Juice row: CC juice (AC has no lunch juice)
        wc(ws, R['lunch_juice'],    col, n(l.get('lunch_juice', {}).get('cc'), items))
        wc(ws, R['lunch_soup'],     col, reg(l.get('lunch_soup', {}).get('cc'), items, reg_lookup))
        wc(ws, R['lunch_crackers'], col, 'Crackers')

        if chef == 'lunch':
            wc(ws, R['lunch_entree_cc'], col, 'Chef Special Hot or Cold Entrée')
            wc(ws, R['lunch_starch_cc'], col, 'Chef Special Hot or Cold Grain')
            wc(ws, R['lunch_veg_cc'],    col, 'Chef Special Hot or Cold Vegetables')
            wc(ws, R['lunch_adt'],       col, 'CC: Chef Special or Asst. Dessert')
        else:
            # Entree
            cc_le = l.get('lunch_entree', {}).get('cc')
            ac_le = l.get('lunch_entree', {}).get('ac')
            if cc_le == ac_le:
                wc(ws, R['lunch_entree_cc'], col, n(cc_le, items))
            else:
                wc(ws, R['lunch_entree_cc'], col, f'CC: {n(cc_le, items)}' if cc_le else '')
                wc(ws, R['lunch_entree_ac'], col, f'AC: {n(ac_le, items)}' if ac_le else '')

            # Starch
            cc_ls = l.get('lunch_starch', {}).get('cc')
            ac_ls = l.get('lunch_starch', {}).get('ac')
            if cc_ls == ac_ls:
                wc(ws, R['lunch_starch_cc'], col, n(cc_ls, items))
            else:
                wc(ws, R['lunch_starch_cc'], col, f'CC: {n(cc_ls, items)}' if cc_ls else '')
                wc(ws, R['lunch_starch_ac'], col, f'AC: {n(ac_ls, items)}' if ac_ls else '')

            # Veg
            cc_lv = l.get('lunch_veg', {}).get('cc')
            ac_lv = l.get('lunch_veg', {}).get('ac')
            if cc_lv == ac_lv:
                wc(ws, R['lunch_veg_cc'], col, n(cc_lv, items))
            else:
                wc(ws, R['lunch_veg_cc'], col, f'CC: {n(cc_lv, items)}' if cc_lv else '')
                wc(ws, R['lunch_veg_ac'], col, f'AC: {n(ac_lv, items)}' if ac_lv else '')

            wc(ws, R['lunch_adt'],     col, 'CC: Assorted Dessert Tray')

        wc(ws, R['lunch_dessert'], col, n(l.get('lunch_dessert', {}).get('cc'), items))

        # Lunch - Alternate
        cc_lae = l.get('lunch_entree_alt', {}).get('cc')
        ac_lae = l.get('lunch_entree_alt', {}).get('ac')
        wc(ws, R['lunch_alt_entree'], col,
           comb(cc_lae, ac_lae, items, reg_lookup, long_form=True))
        wc(ws, R['lunch_alt_starch'], col,
           n(l.get('lunch_starch_alt', {}).get('cc'), items))

        # Alt veg: AC often gets crudités; CC gets garden salad
        cc_lav = l.get('lunch_veg_alt', {}).get('cc')
        ac_lav = l.get('lunch_veg_alt', {}).get('ac')
        if cc_lav == ac_lav:
            wc(ws, R['lunch_alt_veg_cc'], col, n(cc_lav, items))
        else:
            wc(ws, R['lunch_alt_veg_ac'], col, f'AC: {n(ac_lav, items)}' if ac_lav else '')
            wc(ws, R['lunch_alt_veg_cc'], col,
               n(cc_lav, items) if cc_lav else '')

        # ---- SUPPER ----
        # Juice row: CC juice (AC has no supper juice)
        wc(ws, R['supper_juice'], col, n(s.get('supper_juice', {}).get('cc'), items))

        if chef == 'supper':
            wc(ws, R['supper_entree'], col, 'Chef Special Hot or Cold Entrée')
            wc(ws, R['supper_veg'],    col, 'Chef Special Hot or Cold Vegetables')
            wc(ws, R['supper_adt'],    col, 'CC: Assorted Dessert Tray')
        else:
            # Supper entree: CC and AC get the same item (single kitchen principle)
            wc(ws, R['supper_entree'], col, n(s.get('supper_entree', {}).get('cc'), items))

            # Starch: usually shared; AC has no starch with burgers
            cc_ss = s.get('supper_starch', {}).get('cc')
            ac_ss = s.get('supper_starch', {}).get('ac')
            wc(ws, R['supper_starch'], col, comb(cc_ss, ac_ss, items, reg_lookup))

            # Starch2: Bannock (all streams), Yorkshire Pudding (all), Stuffing (CC only)
            cc_s2 = s.get('supper_starch2', {}).get('cc')
            ac_s2 = s.get('supper_starch2', {}).get('ac')
            if cc_s2 == ac_s2:
                wc(ws, R['supper_starch2'], col, n(cc_s2, items))
            elif cc_s2 and not ac_s2:
                wc(ws, R['supper_starch2'], col, f'CC: {n(cc_s2, items)}')
            else:
                wc(ws, R['supper_starch2'], col, comb(cc_s2, ac_s2, items, reg_lookup))

            wc(ws, R['supper_veg'],  col, n(s.get('supper_veg', {}).get('cc'), items))
            wc(ws, R['supper_veg2'], col, n(s.get('supper_veg2', {}).get('cc'), items))

            # ADT + CC-specific dessert (premium cake) in same cell when applicable
            cc_des = s.get('supper_dessert', {}).get('cc')
            adt_text = 'CC: Assorted Dessert Tray'
            if cc_des and is_cc_only(cc_des, items):
                adt_text = f'CC: Assorted Dessert Tray\nCC: {n(cc_des, items)}'
            wc(ws, R['supper_adt'], col, adt_text)

        # AC primary supper dessert (flips by day of week)
        wc(ws, R['supper_dessert_ac'], col, n(s.get('supper_dessert', {}).get('ac'), items))

        # Supper - Alternate
        cc_sae = s.get('supper_entree_alt', {}).get('cc')
        ac_sae = s.get('supper_entree_alt', {}).get('ac')
        wc(ws, R['supper_alt_entree'], col,
           comb(cc_sae, ac_sae, items, reg_lookup, long_form=True))
        wc(ws, R['supper_alt_starch'], col,
           comb(s.get('supper_starch_alt', {}).get('cc'),
                s.get('supper_starch_alt', {}).get('ac'),
                items, reg_lookup))
        # Fruit alt: CC's pick; AC's alternate is the CC dessert (already shown in adt row)
        wc(ws, R['supper_fruit_alt'], col, n(s.get('supper_fruit_alt', {}).get('cc'), items))


# ============================================================
# SECTION 7: WORKBOOK BUILDERS
# ============================================================

def build_cc_ss(grid, items, reg_lookup, cycle_events, seed):
    wb = openpyxl.Workbook()
    wb.remove(wb.active)  # remove default sheet

    for week in range(1, 5):
        ws   = wb.create_sheet(f'Week {week}')
        days = list(range((week - 1) * 7 + 1, week * 7 + 1))
        setup_sheet(ws, MERGES_CC)
        write_cc_ss_week(ws, week, days, grid, items, reg_lookup, cycle_events)

    return wb


def build_ac(grid, items, reg_lookup, cycle_events, seed):
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    for week in range(1, 5):
        ws   = wb.create_sheet(f'Week {week}')
        days = list(range((week - 1) * 7 + 1, week * 7 + 1))
        setup_sheet(ws, MERGES_AC)
        write_ac_week(ws, week, days, grid, items, reg_lookup, cycle_events)

    return wb


def build_combined(grid, items, reg_lookup, cycle_events, seed):
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    for week in range(1, 5):
        ws   = wb.create_sheet(f'Week {week}')
        days = list(range((week - 1) * 7 + 1, week * 7 + 1))
        setup_sheet(ws, MERGES_COMB)
        write_combined_week(ws, week, days, grid, items, reg_lookup, cycle_events)

    return wb


# ============================================================
# SECTION 8: MAIN RENDER FUNCTION
# ============================================================

def render(grid, data, seed, output_folder='menus'):
    """
    Renders the 28-day grid into three Excel workbooks.

    Parameters:
        grid          — 28-day grid from generate.py
        data          — data bundle from load.py
        seed          — integer seed (used in output filenames)
        output_folder — folder to write workbooks into
    """
    items    = data['items']
    variants = data['variants']
    cycle_events = data.get('cycle_events', {})

    reg_lookup = build_regional_lookup(variants, items)

    Path(output_folder).mkdir(parents=True, exist_ok=True)

    print('Rendering CC/SS workbook...')
    wb_cc = build_cc_ss(grid, items, reg_lookup, cycle_events, seed)
    path_cc = f'{output_folder}/NH_Menu_CC_SS_Seed{seed}.xlsx'
    wb_cc.save(path_cc)
    print(f'  ✅ Saved: {path_cc}')

    print('Rendering AC workbook...')
    wb_ac = build_ac(grid, items, reg_lookup, cycle_events, seed)
    path_ac = f'{output_folder}/NH_Menu_AC_Seed{seed}.xlsx'
    wb_ac.save(path_ac)
    print(f'  ✅ Saved: {path_ac}')

    print('Rendering combined CC+AC workbook...')
    wb_comb = build_combined(grid, items, reg_lookup, cycle_events, seed)
    path_comb = f'{output_folder}/NH_Menu_Combined_Seed{seed}.xlsx'
    wb_comb.save(path_comb)
    print(f'  ✅ Saved: {path_comb}')

    return path_cc, path_ac, path_comb


# ============================================================
# RUN
# ============================================================

if __name__ == '__main__':
    from load import load
    from generate import generate

    data = load(DATABASE_FILE)
    if data:
        grid, logs = generate(data, seed=SEED)
        render(grid, data, seed=SEED, output_folder=OUTPUT_FOLDER)
