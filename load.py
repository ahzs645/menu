# ============================================================
# NH Menu Generator — Load Phase
# ============================================================
# This file reads the Excel database into memory and validates
# it before the generator runs. If anything is wrong with the
# database, this file will report it in plain English and stop.
# ============================================================

import openpyxl
from pathlib import Path

# --- Configuration (the only thing you ever change) ---
SEED = 42
OUTPUT_FOLDER = "menus"
DATABASE_FILE = "NH_Menu_Database_20260411.xlsx"


# ============================================================
# READING FUNCTIONS
# Each function reads one sheet and returns a Python structure
# ============================================================

def load_items(sheet):
    """
    Reads the items sheet.
    Returns a dictionary keyed by item_id.

    Only includes items where active=True. Inactive items are skipped
    entirely — they exist in the database as historical records but the
    generator and renderer both ignore them.

    items['BEEF_STROGANOFF'] = {
        'name': 'Beef Stroganoff',
        'food_category': 'Entree',
        'protein_primary': 'beef',
        'sauce_type': 'cream',
        'item_role': 'schedulable',
        ... all other columns ...
    }
    """
    items = {}

    # Row 3 is the header row in this database
    headers = [cell.value for cell in sheet[3]]

    # Row 4 onward is data
    for row in sheet.iter_rows(min_row=4, values_only=True):

        # Skip completely empty rows
        if not row[0]:
            continue

        # Pair each header with its value in this row
        item = dict(zip(headers, row))

        # Gate 1: skip inactive items entirely
        if item.get('active') != True:
            continue

        # Store it keyed by item_id
        items[item['item_id']] = item

    return items


def load_item_slots(sheet, items):
    """
    Reads the item_slots sheet and builds pool lookup tables.
    Returns a nested dictionary: stream → slot → role → list of item_ids.

    Only includes items that are active (already filtered in load_items)
    and have item_role='schedulable'. Non-schedulable items (renderer_only,
    regional_variant, capability_variant) have no business in generator pools.

    pools['cc']['supper_entree']['primary'] = ['BEEF_STROGANOFF', 'ROAST_BEEF', ...]
    pools['ac']['breakfast_starch']['alternate'] = ['ENGLISH_MUFFIN_WITH_RASPBERRY_JAM', ...]
    """
    pools = {}

    for row in sheet.iter_rows(min_row=4, values_only=True):

        if not row[0]:
            continue

        item_id, meal_slot, stream, service_role = row

        # Gate 2: skip items not in items dict (inactive) or not schedulable
        if item_id not in items:
            continue
        if items[item_id].get('item_role') != 'schedulable':
            continue

        # Build the nested structure layer by layer
        if stream not in pools:
            pools[stream] = {}

        if meal_slot not in pools[stream]:
            pools[stream][meal_slot] = {}

        if service_role not in pools[stream][meal_slot]:
            pools[stream][meal_slot][service_role] = []

        pools[stream][meal_slot][service_role].append(item_id)

    return pools


def load_menu_slots(sheet):
    """
    Reads the menu_slots sheet.
    Returns a dictionary keyed by meal_slot name.

    slots['supper_entree'] = {
        'streams': 'cc|ac',
        'mandatory': True,
        'trigger_condition': None,
        'days_before_repeat': 7,
        'notes': '...'
    }
    """
    slots = {}
    headers = [cell.value for cell in sheet[3]]

    for row in sheet.iter_rows(min_row=4, values_only=True):
        if not row[0]:
            continue

        slot = dict(zip(headers, row))
        slots[slot['meal_slot']] = slot

    return slots


def load_compatibility(sheet):
    """
    Reads the compatibility sheet.
    Returns a list of rule dictionaries.
    Pipe-separated values (e.g. 'mashed|potato|noodle') are split into lists.

    rules[0] = {
        'rule_id': 'EF001',
        'if_type': 'food_subtype',
        'if_value': ['stir_fry'],
        'relation': 'forbids',
        'then_type': 'food_subtype',
        'then_value': ['mashed', 'potato', 'noodle', 'bread', 'other'],
        'applies_to_meal': 'supper',
        'applies_to_slot': 'supper_starch',
        'notes': '...'
    }
    """
    rules = []
    headers = [cell.value for cell in sheet[3]]

    for row in sheet.iter_rows(min_row=4, values_only=True):
        if not row[0]:
            continue

        rule = dict(zip(headers, row))

        # Split pipe-separated values into proper lists
        # 'mashed|potato|noodle' → ['mashed', 'potato', 'noodle']
        # 'gravy' → ['gravy']  (consistent — always a list)
        rule['if_value'] = rule['if_value'].split('|')
        rule['then_value'] = rule['then_value'].split('|')

        rules.append(rule)

    return rules


def load_concept_variants(sheet):
    """
    Reads the concept_item_variants sheet.
    Returns a nested dictionary: concept_id → site_group → dict with
    item_id, variant_type, and canonical flag.

    variants['SOUP_BEEF_BARLEY']['kel'] = {
        'item_id': 'BEEF_MUSHROOM_BARLEY',
        'variant_type': 'regional',
        'canonical': True,
    }
    variants['BFAST_JAM_RASPBERRY']['cc'] = {
        'item_id': 'TOAST_WITH_RASPBERRY_JAM',
        'variant_type': 'stream',
        'canonical': None,
    }
    """
    variants = {}
    headers = [cell.value for cell in sheet[3]]

    for row in sheet.iter_rows(min_row=4, values_only=True):
        if not row[0]:
            continue

        entry = dict(zip(headers, row))
        concept_id   = entry['concept_item_id']
        site_group   = entry['site_group']
        variant_item = entry['variant_item_id']
        variant_type = entry.get('variant_type')
        canonical    = entry.get('canonical')

        if concept_id not in variants:
            variants[concept_id] = {}

        variants[concept_id][site_group] = {
            'item_id':       variant_item,
            'variant_type':  variant_type,
            'canonical':     canonical,
        }

    return variants




def load_cycle_events(sheet):
    """
    Reads the cycle_events sheet.
    Returns a dict keyed by (week, day_of_week, meal) tuples.

    Usage in generator/renderer:
        if (week, dow, 'lunch') in data['cycle_events']:
            # this is a chef_special lunch day
    """
    events = {}
    headers = [cell.value for cell in sheet[3]]

    for row in sheet.iter_rows(min_row=4, values_only=True):
        if not row[0]:
            continue
        entry = dict(zip(headers, row))
        key = (int(entry['week']), int(entry['day_of_week']), entry['meal'])
        events[key] = {
            'event_type': entry['event_type'],
            'notes':      entry.get('notes', ''),
        }

    return events


# ============================================================
# VALIDATION
# Checks the loaded data for problems before generating
# ============================================================

def validate(items, pools, slots, rules, variants):
    """
    Checks loaded data for problems.
    Returns a list of plain English error messages.
    An empty list means everything is fine.
    """
    errors = []

    # Check 1: Every item_id referenced in pools must exist in items
    # and must be schedulable (non-schedulable items should not be in pools)
    for stream in pools:
        for slot in pools[stream]:
            for role in pools[stream][slot]:
                for item_id in pools[stream][slot][role]:
                    if item_id not in items:
                        errors.append(
                            f"item_slots references '{item_id}' "
                            f"(slot: {slot}, stream: {stream}) "
                            f"but this item_id does not exist in the items sheet."
                        )
                    elif items[item_id].get('item_role') != 'schedulable':
                        errors.append(
                            f"item_slots references '{item_id}' "
                            f"(slot: {slot}, stream: {stream}) "
                            f"but item_role='{items[item_id].get('item_role')}' — "
                            f"only schedulable items may appear in item_slots."
                        )

    # Check 2: Every item_id in compatibility rules must exist in items
    for rule in rules:
        if rule['if_type'] == 'item':
            for item_id in rule['if_value']:
                if item_id not in items:
                    errors.append(
                        f"Compatibility rule {rule['rule_id']} references "
                        f"'{item_id}' in if_value but this item does not exist."
                    )
        if rule['then_type'] == 'item':
            for item_id in rule['then_value']:
                if item_id not in items:
                    errors.append(
                        f"Compatibility rule {rule['rule_id']} references "
                        f"'{item_id}' in then_value but this item does not exist."
                    )

    # Check 3: Every pool must have at least one item
    for stream in pools:
        for slot in pools[stream]:
            for role in pools[stream][slot]:
                if len(pools[stream][slot][role]) == 0:
                    errors.append(
                        f"Pool for stream='{stream}', slot='{slot}', "
                        f"role='{role}' is empty — generator cannot fill this slot."
                    )

    # Check 4: Every concept variant must point to a real item
    for concept_id in variants:
        for site_group in variants[concept_id]:
            entry = variants[concept_id][site_group]
            item_id = entry['item_id']
            if item_id not in items:
                errors.append(
                    f"Concept variant '{concept_id}' ({site_group}) points to "
                    f"'{item_id}' which does not exist in the active items sheet."
                )

    # Check 5: For regional/capability concepts, exactly one variant must be canonical
    from collections import defaultdict
    concept_types = defaultdict(list)
    for concept_id in variants:
        for site_group, entry in variants[concept_id].items():
            if entry.get('variant_type') in ('regional', 'capability'):
                concept_types[concept_id].append(entry.get('canonical'))

    for concept_id, canonicals in concept_types.items():
        true_count = sum(1 for c in canonicals if c is True)
        if true_count != 1:
            errors.append(
                f"Concept '{concept_id}' is regional/capability but has "
                f"{true_count} canonical variants (expected exactly 1)."
            )

    return errors


# ============================================================
# MAIN LOAD FUNCTION
# Calls all reading functions, runs validation, returns bundle
# ============================================================

def load(database_file):
    """
    Reads the full database into memory and validates it.
    Returns a data bundle the generator can use, or None if there are errors.
    """
    print(f"Loading database: {database_file}")

    # Check the file exists before trying to open it
    if not Path(database_file).exists():
        print(f"\n❌ Database file not found: {database_file}")
        print("Check that the filename and folder are correct.")
        return None

    # Open the workbook once — pass individual sheets to each function
    wb = openpyxl.load_workbook(database_file)

    # Load each sheet into memory
    items      = load_items(wb['items'])
    pools      = load_item_slots(wb['item_slots'], items)
    slots      = load_menu_slots(wb['menu_slots'])
    rules      = load_compatibility(wb['compatibility'])
    variants   = load_concept_variants(wb['concept_item_variants'])
    cycle_events = load_cycle_events(wb['cycle_events'])

    # Validate everything before the generator starts
    errors = validate(items, pools, slots, rules, variants)

    # If there are errors, report them and stop
    if errors:
        print("\n--- DATABASE ERRORS ---")
        for error in errors:
            print(f"  ❌ {error}")
        print(f"\n{len(errors)} problem(s) found. Fix the above before running the generator.")
        return None

    # Success — print a summary
    print(f"  ✅ {len(items)} items loaded")
    print(f"  ✅ {len(rules)} compatibility rules loaded")
    print(f"  ✅ {len(slots)} meal slots loaded")
    print(f"  ✅ {len(variants)} concept variants loaded")
    print(f"  ✅ {len(cycle_events)} cycle events loaded")
    print("Database loaded successfully.\n")

    # Return everything as one bundle
    return {
        'items':        items,
        'pools':        pools,
        'slots':        slots,
        'rules':        rules,
        'variants':     variants,
        'cycle_events': cycle_events,
    }


# ============================================================
# RUN
# This block only executes when you run this file directly
# ============================================================

if __name__ == "__main__":
    data = load(DATABASE_FILE)
