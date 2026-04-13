# ============================================================
# NH Menu Generator — Generate Phase
# ============================================================
# This file fills a 28-day menu grid.
# It expects the data bundle produced by load.py as input.
#
# Fill order:
#   Pass 1: All 28 supper primary entrees
#   Pass 2: All 28 supper supporting slots (starch, soup, veg, etc.)
#   Pass 3: All 28 lunch primary entrees
#   Pass 4: All 28 lunch supporting slots
#   Pass 5: Breakfast, day by day
# ============================================================

import random

# ============================================================
# CONFIGURATION
# ============================================================

# Repeat gap and max appearances per cycle are now database-driven.
# days_before_repeat is read from the menu_slots sheet per slot.
# max_per_cycle is read from the items sheet per item.
# No hard-coded scheduling constants remain here.


# ============================================================
# SECTION 1: THE GRID AND TRACKING TABLES
# ============================================================

def build_empty_grid():
    """
    Creates a 28-day empty grid.
    The grid is the main output — every slot for every day lives here.

    Structure:
        grid[day_number] = {
            'supper': {
                'supper_entree': {'cc': None, 'ac': None},
                'supper_starch': {'cc': None, 'ac': None},
                ...
            },
            'lunch': { ... },
            'breakfast': { ... }
        }

    Day numbers run 1–28.
    Most slots will have the same item_id for cc and ac (shared kitchen
    production). The cc/ac split is used only when streams diverge
    — e.g. CC gets Stuffing on Turkey Sundays, AC does not.

    Slots start as None. A None in the final grid means the slot
    did not fire for that day (suppressed or not triggered).
    """
    grid = {}
    for day in range(1, 29):
        grid[day] = {
            'supper': {},
            'lunch': {},
            'breakfast': {}
        }
    return grid



# ============================================================
# SECTION 2: QUEUE SYSTEM
# ============================================================
#
# A queue is a shuffled list of item_ids that the generator works
# through front to back. When exhausted, it reshuffles and starts
# again. This guarantees every item in the pool is used before
# anything repeats — the fix for "garden salad every day".
#
# Each pool (stream + slot + role combination) gets its own queue.
# Queues are built once at the start from the pools loaded by load.py.
# ============================================================

def build_queues(pools, slots, rng, items):
    """
    Creates one queue for every pool in the database.
    Returns a queues dictionary parallel in structure to pools:

        queues['cc']['supper_entree']['primary'] = QueueState(...)

    Gap enforcement and max_per_cycle are read from the database:
      - days_before_repeat comes from the menu_slots sheet (slot-level)
      - max_per_cycle comes from the items sheet (item-level)

    Non-schedulable items are filtered out by load.py before pools are
    built, so no exclusion list is needed here.
    """
    queues = {}
    for stream in pools:
        queues[stream] = {}
        for slot in pools[stream]:
            queues[stream][slot] = {}
            # Read gap for this slot from the database (None = no gap)
            gap = slots.get(slot, {}).get('days_before_repeat') or 0
            gap = int(gap) if gap else 0
            for role in pools[stream][slot]:
                item_ids = pools[stream][slot][role]
                queues[stream][slot][role] = QueueState(
                    item_ids=item_ids,
                    slot_name=slot,
                    repeat_gap=gap,
                    items=items,
                    rng=rng
                )
    return queues


class QueueState:
    """
    Manages the shuffle-and-deal queue for one pool.

    Internal state:
        - remaining: items not yet dealt this pass (front = next to deal)
        - used_this_pass: items already dealt this pass, with the day
          they were last used (needed for gap enforcement at reshuffle)
        - pass_number: which pass we're on (1 = first shuffle, 2 = second, ...)

    repeat_gap — read from menu_slots.days_before_repeat via the database.
        If > 0, items used within this many days are held to the back of
        the reshuffle queue. Only slots with a non-zero gap enforce this.

    max_per_cycle — read from items.max_per_cycle via the database.
        If set on an item, that item is removed from the queue once it
        has been used that many times in the current 28-day cycle.
        None means no cap — the item recirculates freely.
    """

    def __init__(self, item_ids, slot_name, repeat_gap, items, rng):
        self.slot_name  = slot_name
        self.repeat_gap = repeat_gap          # 0 = no gap enforcement
        self.items      = items               # full items dict for max_per_cycle lookup
        self.rng        = rng
        self.pass_number = 1

        # Tracking: item_id → day last used (None = not yet used this cycle)
        self.last_used_day = {iid: None for iid in item_ids}

        # Tracking: item_id → times used this cycle (for max_per_cycle)
        self.use_count = {iid: 0 for iid in item_ids}

        # Full pool — rebuilt each pass after removing exhausted items
        self.all_items = list(item_ids)

        # Start with a fresh shuffle
        self.remaining = list(self.all_items)
        self.rng.shuffle(self.remaining)

    def _at_cycle_limit(self, item_id):
        """Returns True if this item has hit its max_per_cycle cap."""
        cap = self.items.get(item_id, {}).get('max_per_cycle')
        if cap is None:
            return False
        return self.use_count.get(item_id, 0) >= int(cap)

    def _reshuffle(self, current_day):
        """
        Called when remaining is empty. Reshuffles for the next pass.

        Items that have hit their max_per_cycle cap are permanently
        excluded from this and future passes for the rest of the cycle.

        For slots with repeat_gap > 0: items used within the gap window
        are held to the back of the new queue, not the front.

        For slots with repeat_gap == 0: all eligible items reshuffled freely.
        """
        self.pass_number += 1

        # Exclude items that have hit their cycle cap
        eligible = [iid for iid in self.all_items if not self._at_cycle_limit(iid)]

        if self.repeat_gap > 0:
            ready = []
            held  = []
            for iid in eligible:
                last_day = self.last_used_day.get(iid)
                if last_day is None or (current_day - last_day) >= self.repeat_gap:
                    ready.append(iid)
                else:
                    held.append(iid)
            self.rng.shuffle(ready)
            self.rng.shuffle(held)
            self.remaining = ready + held
        else:
            self.remaining = list(eligible)
            self.rng.shuffle(self.remaining)

    def peek_all(self):
        """Returns current queue order without consuming anything."""
        return list(self.remaining)

    def consume(self, item_id, current_day):
        """
        Marks item_id as used on current_day.
        Updates last_used_day and use_count.
        Reshuffles if the queue is now empty.
        """
        if item_id in self.remaining:
            self.remaining.remove(item_id)

        self.last_used_day[item_id] = current_day
        self.use_count[item_id] = self.use_count.get(item_id, 0) + 1

        if not self.remaining:
            self._reshuffle(current_day)


# ============================================================
# SECTION 3: COMPATIBILITY CHECKER
# ============================================================
#
# When pick() has a candidate item, it checks whether that item
# is compatible with what's already been placed in the meal.
# This function does that check using the loaded compatibility rules.
# ============================================================

# All relation names that express a "must not pair" constraint.
# Custom relation names in the database are treated as forbids.
FORBID_RELATIONS = {
    'forbids',
    'forbids_entree_sauce_type',
    'requires_starch_not',
    'forbids_same_subtype',
}


def _matches(item_id, item, check_type, check_values):
    """
    Returns True if this item matches the given type + value list.
    Used by is_compatible() for both IF and THEN side checks.
    """
    if check_type == 'item':
        return item_id in check_values
    elif check_type == 'food_subtype':
        return item.get('food_subtype') in check_values
    elif check_type == 'protein_primary':
        return item.get('protein_primary') in check_values
    elif check_type == 'sauce_type':
        return item.get('sauce_type') in check_values
    return False


def is_compatible(candidate_id, meal_context, rules, items):
    """
    Returns True if candidate_id is compatible with the current meal context.
    Returns False if any forbid-family rule is violated.

    Checks TWO directions for every rule because the candidate might be
    on either side of the rule depending on fill order:

    FORWARD:  placed item matches IF → candidate must not match THEN
    REVERSE:  candidate matches IF   → no placed item may match THEN

    Example — EF005 (soya rice forbids western subtypes):
        When picking starch after entree is placed:
        - Forward: placed entree is soya rice? No (it's an entrée item).
        - Reverse: candidate (soya rice) matches IF → placed entree
          must not have food_subtype=stew → catches Beef Stroganoff.

    'requires' rules (hard pairs like Soup→Crackers) are handled
    directly in fill logic and ignored here.
    'prefers' rules are handled in pick() as candidate ordering.
    """
    candidate = items[candidate_id]

    for rule in rules:
        if rule['relation'] not in FORBID_RELATIONS:
            continue

        placed_items = [
            (pid, items[pid])
            for pid in meal_context.values()
            if pid is not None
        ]

        # --- FORWARD: placed item triggers IF → candidate must not match THEN ---
        for placed_id, placed_item in placed_items:
            if _matches(placed_id, placed_item, rule['if_type'], rule['if_value']):
                if _matches(candidate_id, candidate, rule['then_type'], rule['then_value']):
                    return False

        # --- REVERSE: candidate triggers IF → placed items must not match THEN ---
        if _matches(candidate_id, candidate, rule['if_type'], rule['if_value']):
            for placed_id, placed_item in placed_items:
                if _matches(placed_id, placed_item, rule['then_type'], rule['then_value']):
                    return False

    return True


# ============================================================
# SECTION 4: DAY METADATA
# ============================================================

# The cycle starts on a Monday and runs for 28 days.
# Week 1 = days 1–7, Week 2 = days 8–14, etc.
# Day of week: 0=Monday, 1=Tuesday, ..., 6=Sunday

CHEF_SPECIAL_DAYS = {
    # (week, day_of_week): meal
    (2, 3): 'lunch',    # Week 2 Thursday lunch
    (4, 2): 'supper',   # Week 4 Wednesday supper
}


def build_day_metadata(cycle_events=None):
    """
    Pre-computes fixed facts about each of the 28 days.
    Returns a dict indexed by day number (1–28).

    day_meta[day] = {
        'week':         1–4,
        'day_of_week':  0=Mon … 6=Sun,
        'day_name':     'Monday' … 'Sunday',
        'is_friday':    True/False,
        'chef_special': None / 'lunch' / 'supper'
    }

    cycle_events — from load.py data bundle. If None, falls back to
    hardcoded values matching the database (backwards compatibility).
    """
    if cycle_events is None:
        cycle_events = {
            (2, 3, 'lunch'):  {'event_type': 'chef_special'},
            (4, 2, 'supper'): {'event_type': 'chef_special'},
        }

    day_names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday',
                 'Friday', 'Saturday', 'Sunday']

    day_meta = {}
    for day in range(1, 29):
        week = (day - 1) // 7 + 1
        dow  = (day - 1) % 7

        chef_special = None
        for meal in ('lunch', 'supper'):
            entry = cycle_events.get((week, dow, meal))
            if entry and entry.get('event_type') == 'chef_special':
                chef_special = meal
                break

        day_meta[day] = {
            'week':         week,
            'day_of_week':  dow,
            'day_name':     day_names[dow],
            'is_friday':    dow == 4,
            'chef_special': chef_special,
        }

    return day_meta


# ============================================================
# SECTION 5: THE PICK FUNCTION
# ============================================================
#
# pick() is called every time a slot needs to be filled.
# It works through the queue for that pool, finds the first
# valid candidate, and returns it.
#
# "Valid" means:
#   1. Passes all hard compatibility rules (is_compatible check)
#   2. Passes stream availability (item must be available for this stream)
#   3. Any additional constraints passed in by the caller
#      (e.g. "protein must differ from X")
#
# If the first item in the queue fails, it gets skipped (moved to
# the back of remaining) and the next is tried.
# If the entire queue is exhausted without a valid pick, the
# violation is logged and the least-bad candidate is returned.
# ============================================================

def pick(queue, stream, current_day, meal_context, rules, items,
         logs,
         exclude_proteins=None,
         exclude_items=None,
         require_protein=None,
         prefer_protein=None,
         slot_label='unknown slot'):
    """
    Selects the next valid item from the queue for this slot.

    Parameters:
        queue            — QueueState for this pool
        stream           — 'cc' or 'ac' (for availability check)
        current_day      — day number 1–28 (for consume() and gap tracking)
        meal_context     — dict of already-placed items this meal
        rules            — compatibility rules from load.py
        items            — items dict from load.py
        logs             — dict with two keys:
                             'violations' — list of real rule breaks the RD should review
                             'info'       — list of routine generator decisions
        exclude_proteins — set of protein values that must NOT appear
        exclude_items    — set of item_ids that must NOT be picked (e.g. already
                           placed in another slot this meal — used for breakfast
                           starch dedup where primary and alt pools overlap)
        require_protein  — if set, candidate must have this protein
        prefer_protein   — if set, candidate with this protein scores higher
                           but others remain valid (used for fish Friday)
        slot_label       — plain English label for log messages

    Returns the selected item_id (always — never None).
    """
    if exclude_proteins is None:
        exclude_proteins = set()
    if exclude_items is None:
        exclude_items = set()

    candidates = queue.peek_all()

    # --- Pass 1: Try to find a fully valid candidate ---
    # Walk through queue order. First valid item wins.
    # "prefer_protein" items get tried first if any exist and are valid.

    preferred = []
    normal = []
    for item_id in candidates:
        item = items[item_id]
        # Must be available for this stream
        avail = item.get('availability') or ''
        if stream not in avail.split('|'):
            continue
        # Must not be an excluded protein
        if item.get('protein_primary') in exclude_proteins:
            continue
        # Must not be an explicitly excluded item (e.g. already placed in another slot)
        if item_id in exclude_items:
            continue
        # Must pass required protein filter
        if require_protein and item.get('protein_primary') != require_protein:
            continue
        # Must pass compatibility check
        if not is_compatible(item_id, meal_context, rules, items):
            continue

        # Valid — sort into preferred vs normal.
        # Two sources of preference (both use the preferred bucket):
        #   1. prefer_protein arg (e.g. fish on Fridays)
        #   2. 'prefers' rules in compatibility sheet (e.g. Beef Stroganoff → Egg Noodles)
        is_preferred = False

        if prefer_protein and item.get('protein_primary') == prefer_protein:
            is_preferred = True

        if not is_preferred:
            # Check if any 'prefers' rule links a placed item to this candidate
            for placed_id in meal_context.values():
                if placed_id is None:
                    continue
                placed_item = items[placed_id]
                for rule in rules:
                    if rule['relation'] != 'prefers':
                        continue
                    # Forward: placed item is the IF side, candidate is the THEN side
                    if (_matches(placed_id, placed_item, rule['if_type'], rule['if_value'])
                            and _matches(item_id, item, rule['then_type'], rule['then_value'])):
                        is_preferred = True
                        break
                    # Reverse: candidate is the IF side, placed item is the THEN side
                    if (_matches(item_id, item, rule['if_type'], rule['if_value'])
                            and _matches(placed_id, placed_item, rule['then_type'], rule['then_value'])):
                        is_preferred = True
                        break
                if is_preferred:
                    break

        if is_preferred:
            preferred.append(item_id)
        else:
            normal.append(item_id)

    ordered = preferred + normal

    if ordered:
        chosen = ordered[0]
        queue.consume(chosen, current_day)
        return chosen

    # --- Pass 2: Queue lookahead ---
    # All remaining candidates failed compatibility or other filters.
    # Before relaxing any rules, check the FULL pool (including already-consumed
    # items from this pass) for a valid candidate. Pick the least-recently-used
    # valid item. This handles the case where the queue ran out of compatible
    # items at an inopportune moment — e.g. only soya rice left when the entree
    # is a roast.
    lookahead = []
    for item_id in queue.all_items:
        item = items[item_id]
        avail = item.get('availability') or ''
        if stream not in avail.split('|'):
            continue
        if item.get('protein_primary') in exclude_proteins:
            continue
        if item_id in exclude_items:
            continue
        if require_protein and item.get('protein_primary') != require_protein:
            continue
        if not is_compatible(item_id, meal_context, rules, items):
            continue
        # Sort by last used day (None = never used = most preferred)
        last_day = queue.last_used_day.get(item_id)
        sort_key = last_day if last_day is not None else -1
        lookahead.append((sort_key, item_id))

    if lookahead:
        lookahead.sort(key=lambda x: x[0])
        chosen = lookahead[0][1]
        queue.consume(chosen, current_day)
        logs['info'].append(
            f"Day {current_day} | {slot_label} | "
            f"Queue pass exhausted — borrowed {items[chosen]['name']} "
            f"from full pool (least recently used, all rules satisfied)."
        )
        return chosen

    # --- Pass 3: Soft rule relaxation ---
    # No valid candidate anywhere in the full pool — must relax constraints.
    # These are genuine violations the RD should review.
    # exclude_items is still respected here — placing a duplicate item in
    # the same meal slot would be a visible error regardless of pool pressure.

    # Try again ignoring exclude_proteins (but keep exclude_items)
    fallback = []
    for item_id in candidates:
        item = items[item_id]
        avail = item.get('availability') or ''
        if stream not in avail.split('|'):
            continue
        if item_id in exclude_items:
            continue
        if require_protein and item.get('protein_primary') != require_protein:
            continue
        fallback.append(item_id)

    if fallback:
        chosen = fallback[0]
        queue.consume(chosen, current_day)
        logs['violations'].append(
            f"Day {current_day} | {slot_label} | "
            f"No compatible item found anywhere in pool — compatibility rules relaxed. "
            f"Placed {items[chosen]['name']}. RD review recommended."
        )
        return chosen

    # Ultimate fallback: pick first available item regardless of all rules
    for item_id in candidates:
        item = items[item_id]
        avail = item.get('availability') or ''
        if stream not in avail.split('|'):
            continue
        queue.consume(item_id, current_day)
        logs['violations'].append(
            f"Day {current_day} | {slot_label} | "
            f"No valid candidate found — all rules relaxed. "
            f"Placed {items[item_id]['name']}. RD review required."
        )
        return item_id

    # Should never reach here if pools are non-empty (validated in load.py)
    raise RuntimeError(
        f"pick() failed completely for slot '{slot_label}' on day {current_day}. "
        f"Pool appears empty — this should have been caught by load.py validation."
    )


# ============================================================
# SECTION 6: SUPPER FILL
# ============================================================

# Hard-coded item_ids for triggered or hard-paired slots.
# These are never picked from a queue — they fire based on
# conditions determined by the primary entrée or the day.
BAKED_BANNOCK     = 'BAKED_BANNOCK'
YORKSHIRE_PUDDING = 'YORKSHIRE_PUDDING'
STUFFING          = 'STUFFING'
CRACKERS          = 'CRACKERS'
PITA_BREAD        = 'PITA_BREAD'
MASHED_POTATOES   = 'MASHED_POTATOES'

# Starch2 companion triggers — when these are the primary supper entrée,
# a specific companion starch fires automatically.
ROAST_BEEF  = 'ROAST_BEEF_WITH_GRAVY'
TURKEY      = 'TURKEY_WITH_GRAVY_CRANBERRY_SAUCE'
SPANAKOPITA = 'SPANAKOPITA_WITH_TZATZIKI_SAUCE'


def fill_supper(grid, queues, day_meta, items, rules,
                logs, juice_order):
    """
    Fills all supper slots for all 28 days.

    Pass 1: Loop days 1–28, place primary entrée for each day.
            All entrées placed before any supporting slots, so the
            generator has full visibility of the protein distribution
            when making entrée choices.

    Pass 2: Loop days 1–28, fill all remaining supper slots in order:
            starch2 → veg → primary starch → alt entrée → alt starch
            → CC dessert + fruit → AC and SS dessert derived from CC
            → CC juice

            Veg is picked before primary starch so that veg_contains_starch
            can suppress the starch slot when the chosen veg already provides
            a meaningful starch component.
    """

    # --------------------------------------------------------
    # PASS 1: All 28 supper primary entrées
    # --------------------------------------------------------
    # Supper entrée is shared — CC and AC get the same item.
    #
    # Fill order: Fridays first (require_protein='fish'), then the
    # remaining 24 non-Friday days in day order. Filling Fridays
    # first guarantees all 4 fish picks before the queue starts
    # cycling — no risk of a crowded queue bumping fish to a non-
    # Friday slot late in the cycle.
    # --------------------------------------------------------

    print("  [Supper] Placing primary entrées...")

    friday_days     = [d for d in range(1, 29) if day_meta[d]['is_friday']]
    non_friday_days = [d for d in range(1, 29) if not day_meta[d]['is_friday']]

    for day in friday_days:
        chosen = pick(
            queue          = queues['cc']['supper_entree']['primary'],
            stream         = 'cc',
            current_day    = day,
            meal_context   = {},
            rules          = rules,
            items          = items,
            logs           = logs,
            require_protein = 'fish',
            slot_label     = f'Day {day} supper_entree (Friday fish)'
        )
        grid[day]['supper']['supper_entree'] = {'cc': chosen, 'ac': chosen, 'ss': chosen}

    for day in non_friday_days:
        chosen = pick(
            queue          = queues['cc']['supper_entree']['primary'],
            stream         = 'cc',
            current_day    = day,
            meal_context   = {},
            rules          = rules,
            items          = items,
            logs           = logs,
            slot_label     = f'Day {day} supper_entree'
        )
        grid[day]['supper']['supper_entree'] = {'cc': chosen, 'ac': chosen, 'ss': chosen}

    # --------------------------------------------------------
    # PASS 2: All 28 supper supporting slots
    # --------------------------------------------------------

    print("  [Supper] Filling supporting slots...")

    # AC alternation is day-of-week driven, not a running toggle.
    # Tue/Thu/Sat (dow 1,3,5) are flipped: fruit = primary, dessert = alternate.
    # Mon/Wed/Fri/Sun (dow 0,2,4,6): dessert = primary, fruit = alternate (same as CC).
    AC_FLIPPED_DAYS = {1, 3, 5}

    for day in range(1, 29):
        is_friday             = day_meta[day]['is_friday']
        is_chef_special_supper = (day_meta[day]['chef_special'] == 'supper')
        ac_dessert_flipped    = day_meta[day]['day_of_week'] in AC_FLIPPED_DAYS

        entree_id = grid[day]['supper']['supper_entree']['cc']
        entree    = items[entree_id]

        # meal_context grows as each slot is placed this day.
        # The compatibility checker uses it to evaluate new candidates.
        meal_context = {'supper_entree': entree_id}

        # ---- STARCH 2 (companion starch) ----
        # Fires based on fixed conditions. NOT picked from a queue.
        #
        # Bannock — every Friday, CC and AC (additive — primary starch
        #           still fires on Bannock Fridays)
        # Yorkshire Pudding — when primary entrée is Roast Beef
        # Stuffing — when primary entrée is Turkey, CC only
        # Focaccia — with certain pasta entrées (deferred: RD-01 pending)

        starch2_cc = None
        starch2_ac = None
        starch2_ss = None

        if is_friday:
            starch2_cc = BAKED_BANNOCK
            starch2_ac = BAKED_BANNOCK
            starch2_ss = BAKED_BANNOCK
        elif entree_id == ROAST_BEEF:
            starch2_cc = YORKSHIRE_PUDDING
            starch2_ac = YORKSHIRE_PUDDING
            starch2_ss = YORKSHIRE_PUDDING
        elif entree_id == TURKEY:
            starch2_cc = STUFFING   # CC and SS
            starch2_ac = None
            starch2_ss = STUFFING

        grid[day]['supper']['supper_starch2'] = {'cc': starch2_cc, 'ac': starch2_ac, 'ss': starch2_ss}

        # ---- VEGETABLES ----
        # Veg is picked before primary starch so that veg_contains_starch
        # can suppress the starch slot when the chosen veg already provides
        # a meaningful starch component (e.g. Roasted Cauli Brussels & Yam).
        # Mixed Blend counts as 2 units — fills both veg slots alone.
        # Single vegetable fills only 1 unit — pick a second from veg2 pool.
        # Supper veg is shared between CC, AC, and SS.

        veg_id = pick(
            queue        = queues['cc']['supper_veg']['primary'],
            stream       = 'cc',
            current_day  = day,
            meal_context = meal_context,
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} supper_veg'
        )

        grid[day]['supper']['supper_veg'] = {'cc': veg_id, 'ac': veg_id, 'ss': veg_id}
        meal_context['supper_veg'] = veg_id

        veg2_id = None
        if items[veg_id].get('vegetable_type') == 'Single':
            veg2_id = pick(
                queue         = queues['cc']['supper_veg2']['primary'],
                stream        = 'cc',
                current_day   = day,
                meal_context  = meal_context,
                rules         = rules,
                items         = items,
                logs          = logs,
                exclude_items = {veg_id},
                slot_label    = f'Day {day} supper_veg2'
            )

        grid[day]['supper']['supper_veg2'] = {'cc': veg2_id, 'ac': veg2_id, 'ss': veg2_id}

        # ---- PRIMARY STARCH ----
        # Suppressed when:
        #   (a) entrée does not need starch for that stream (entree_needs_starch)
        #   (b) starch2 is the SOLE starch for that stream (Yorkshire Pudding or
        #       Stuffing days) — Bannock is additive so primary still fires Fridays
        #   (c) the chosen veg contains a meaningful starch component
        #       (veg_contains_starch=True) — verified in source menus

        _ens = (entree.get('entree_needs_starch') or '')
        entree_needs_starch_cc = 'cc' in _ens.split('|')
        entree_needs_starch_ac = 'ac' in _ens.split('|')
        entree_needs_starch_ss = 'ss' in _ens.split('|')
        cc_starch2_is_sole   = starch2_cc in (YORKSHIRE_PUDDING, STUFFING)
        ac_starch2_is_sole   = starch2_ac == YORKSHIRE_PUDDING
        ss_starch2_is_sole   = starch2_ss in (YORKSHIRE_PUDDING, STUFFING)

        # If the chosen veg already provides starch, suppress for all streams.
        if items[veg_id].get('veg_contains_starch') == True:
            entree_needs_starch_cc = False
            entree_needs_starch_ac = False
            entree_needs_starch_ss = False

        starch_cc = None
        starch_ac = None
        starch_ss = None

        if entree_needs_starch_cc and not cc_starch2_is_sole:
            starch_cc = pick(
                queue        = queues['cc']['supper_starch']['primary'],
                stream       = 'cc',
                current_day  = day,
                meal_context = meal_context,
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} supper_starch'
            )

        if entree_needs_starch_ac and not ac_starch2_is_sole:
            if starch_cc is not None:
                ac_avail = (items[starch_cc].get('availability') or '').split('|')
                starch_ac = starch_cc if 'ac' in ac_avail else pick(
                    queue        = queues['ac']['supper_starch']['primary'],
                    stream       = 'ac',
                    current_day  = day,
                    meal_context = meal_context,
                    rules        = rules,
                    items        = items,
                    logs         = logs,
                    slot_label   = f'Day {day} supper_starch (ac independent)'
                )
            else:
                starch_ac = pick(
                    queue        = queues['ac']['supper_starch']['primary'],
                    stream       = 'ac',
                    current_day  = day,
                    meal_context = meal_context,
                    rules        = rules,
                    items        = items,
                    logs         = logs,
                    slot_label   = f'Day {day} supper_starch (ac, Turkey day)'
                )

        # SS follows CC starch if available, else picks independently
        if entree_needs_starch_ss and not ss_starch2_is_sole:
            if starch_cc is not None:
                ss_avail = (items[starch_cc].get('availability') or '').split('|')
                starch_ss = starch_cc if 'ss' in ss_avail else pick(
                    queue        = queues['ss']['supper_starch']['primary'],
                    stream       = 'ss',
                    current_day  = day,
                    meal_context = meal_context,
                    rules        = rules,
                    items        = items,
                    logs         = logs,
                    slot_label   = f'Day {day} supper_starch (ss independent)'
                )
            else:
                starch_ss = pick(
                    queue        = queues['ss']['supper_starch']['primary'],
                    stream       = 'ss',
                    current_day  = day,
                    meal_context = meal_context,
                    rules        = rules,
                    items        = items,
                    logs         = logs,
                    slot_label   = f'Day {day} supper_starch (ss, Turkey day)'
                )

        grid[day]['supper']['supper_starch'] = {'cc': starch_cc, 'ac': starch_ac, 'ss': starch_ss}
        if starch_cc:
            meal_context['supper_starch'] = starch_cc

        # ---- ALTERNATE ENTRÉE ----
        # Hard rule: protein_primary must differ from primary entrée.
        # Shared between CC, AC, and SS.

        primary_protein = entree.get('protein_primary')
        alt_meal_context = {'supper_veg': veg_id}

        alt_entree_id = pick(
            queue            = queues['cc']['supper_entree_alt']['alternate'],
            stream           = 'cc',
            current_day      = day,
            meal_context     = alt_meal_context,
            rules            = rules,
            items            = items,
            logs             = logs,
            exclude_proteins = {primary_protein} if primary_protein else set(),
            slot_label       = f'Day {day} supper_entree_alt'
        )

        grid[day]['supper']['supper_entree_alt'] = {'cc': alt_entree_id, 'ac': alt_entree_id, 'ss': alt_entree_id}
        meal_context['supper_entree_alt'] = alt_entree_id

        # ---- ALTERNATE STARCH ----
        # Evaluated per stream — CC/SS share Stuffing on Turkey days,
        # AC does not. SS follows the same logic as CC.
        #
        # Rules in priority order:
        #   1. Spanakopita → Pita Bread (hard pair, all streams)
        #   2. Chef Special supper → suppress all
        #   3. Alt entrée starch_included = True → suppress all
        #   4. Per stream: that stream's primary starch is already Mashed Potatoes → suppress
        #   5. Otherwise → Mashed Potatoes

        alt_entree    = items[alt_entree_id]
        alt_starch_cc = None
        alt_starch_ac = None
        alt_starch_ss = None

        if alt_entree_id == SPANAKOPITA:
            alt_starch_cc = PITA_BREAD
            alt_starch_ac = PITA_BREAD
            alt_starch_ss = PITA_BREAD
        elif is_chef_special_supper:
            pass  # Suppress all streams on Chef Special supper day
        elif not any(s in (alt_entree.get('entree_needs_starch') or '').split('|') 
                     for s in ['cc','ac','ss']):
            pass  # Starch is built into the alternate entrée — suppress all
        else:
            if starch_cc != MASHED_POTATOES:
                alt_starch_cc = MASHED_POTATOES
            if starch_ac != MASHED_POTATOES:
                alt_starch_ac = MASHED_POTATOES
            if starch_ss != MASHED_POTATOES:
                alt_starch_ss = MASHED_POTATOES

        grid[day]['supper']['supper_starch_alt'] = {'cc': alt_starch_cc, 'ac': alt_starch_ac, 'ss': alt_starch_ss}

        # ---- DESSERT — CC picks, AC derives ----
        # CC always gets dessert as primary, fruit as alternate.
        # AC derives from CC's picks using the single kitchen principle:
        #   Non-flip days (Mon/Wed/Fri/Sun): AC primary = CC's dessert,
        #                                    AC alt     = CC's fruit
        #   Flip days (Tue/Thu/Sat):         AC primary = CC's fruit,
        #                                    AC alt     = CC's dessert
        #
        # Pie exception: pies are CC-only (availability=cc). When CC picks
        # a pie, AC cannot share it. On those days AC picks independently
        # from its own dessert queue (which contains no pies).
        # On a flip+pie day, CC's dessert (pie) would go to AC's alt slot —
        # since AC can't have the pie, AC picks independently for that slot.

        cc_dessert_id = pick(
            queue        = queues['cc']['supper_dessert']['primary'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} supper_dessert (cc)'
        )
        cc_fruit_id = pick(
            queue        = queues['cc']['supper_fruit_alt']['alternate'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} supper_fruit_alt (cc)'
        )

        grid[day]['supper']['supper_dessert']     = {'cc': cc_dessert_id}
        grid[day]['supper']['supper_fruit_alt']   = {'cc': cc_fruit_id}
        grid[day]['supper']['supper_dessert_alt'] = {}

        cc_dessert_is_pie = (items[cc_dessert_id].get('food_subtype') == 'pie')

        if not ac_dessert_flipped:
            # Non-flip: AC primary = CC's dessert (or independent if pie),
            #           AC alt     = CC's fruit
            if cc_dessert_is_pie:
                ac_primary_id = pick(
                    queue        = queues['ac']['supper_dessert']['primary'],
                    stream       = 'ac',
                    current_day  = day,
                    meal_context = {},
                    rules        = rules,
                    items        = items,
                    logs         = logs,
                    slot_label   = f'Day {day} supper_dessert (ac, pie exception)'
                )
            else:
                ac_primary_id = cc_dessert_id
            ac_alt_id = cc_fruit_id
        else:
            # Flip: AC primary = CC's fruit,
            #       AC alt     = CC's dessert (or independent if pie)
            ac_primary_id = cc_fruit_id
            if cc_dessert_is_pie:
                ac_alt_id = pick(
                    queue        = queues['ac']['supper_dessert']['primary'],
                    stream       = 'ac',
                    current_day  = day,
                    meal_context = {},
                    rules        = rules,
                    items        = items,
                    logs         = logs,
                    slot_label   = f'Day {day} supper_dessert_alt (ac, pie exception flip)'
                )
            else:
                ac_alt_id = cc_dessert_id

        grid[day]['supper']['supper_dessert']['ac']     = ac_primary_id
        grid[day]['supper']['supper_dessert_alt']['ac'] = ac_alt_id

        # ---- DESSERT — SS derives from CC ----
        # SS trigger: CC picked an item SS can't serve (availability doesn't include ss).
        # Non-trigger days: SS gets CC's dessert. SS always gets CC's fruit.
        # Trigger days: SS picks independently from its own dessert queue.
        # SS has no flip pattern — dessert is always primary, fruit always alternate.

        cc_dessert_ss_available = 'ss' in (items[cc_dessert_id].get('availability') or '').split('|')

        if cc_dessert_ss_available:
            ss_dessert_id = cc_dessert_id
        else:
            ss_dessert_id = pick(
                queue        = queues['ss']['supper_dessert']['primary'],
                stream       = 'ss',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} supper_dessert (ss, cc-unavailable)'
            )

        grid[day]['supper']['supper_dessert']['ss']   = ss_dessert_id
        grid[day]['supper']['supper_fruit_alt']['ss'] = cc_fruit_id

        # ---- JUICE (CC, AC, and SS) ----
        juice_id = juice_order[(day - 1 + 2) % 3]
        grid[day]['supper']['supper_juice'] = {'cc': juice_id, 'ac': juice_id, 'ss': juice_id}



# ============================================================
# SECTION 7: LUNCH FILL
# ============================================================

# Hard-coded item_ids for lunch triggered/hard-paired slots
LETTUCE_TOMATO_ONION_GARNISH = 'LETTUCE_TOMATO_ONION_GARNISH'
CORN_BREAD                   = 'CORN_BREAD'

# Lunch chili items — must be paired with Corn Bread
CHILI_ITEMS = {
    'BEEF_CHILI', 'THREE_BEAN_CHILI', 'TURKEY_CHILI'
}


def fill_lunch(grid, queues, day_meta, items, rules, logs, juice_order):
    """
    Fills all lunch slots for all 28 days.

    Pass 1: All 28 lunch primary entrées.
    Pass 2: All 28 lunch supporting slots in order:
            starch → soup → crackers → veg (or garnish) → alt veg
            → alt entrée → alt starch → dessert → juice
    """

    # --------------------------------------------------------
    # PASS 1: All 28 lunch primary entrées
    # --------------------------------------------------------
    # When the CC pick is CC-only (not available for AC), AC picks
    # independently from the AC-eligible pool.
    # --------------------------------------------------------

    print("  [Lunch] Placing primary entrées...")

    for day in range(1, 29):
        cc_chosen = pick(
            queue        = queues['cc']['lunch_entree']['primary'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} lunch_entree (cc)'
        )

        # Check if CC pick is also available for AC and SS
        cc_avail = (items[cc_chosen].get('availability') or '').split('|')
        if 'ac' in cc_avail:
            ac_chosen = cc_chosen
        else:
            ac_chosen = pick(
                queue        = queues['ac']['lunch_entree']['primary'],
                stream       = 'ac',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} lunch_entree (ac, cc-only day)'
            )

        if 'ss' in cc_avail:
            ss_chosen = cc_chosen
        else:
            ss_chosen = pick(
                queue        = queues['ss']['lunch_entree']['primary'],
                stream       = 'ss',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} lunch_entree (ss, cc-only day)'
            )

        grid[day]['lunch']['lunch_entree'] = {'cc': cc_chosen, 'ac': ac_chosen, 'ss': ss_chosen}

    # --------------------------------------------------------
    # PASS 2: All 28 lunch supporting slots
    # --------------------------------------------------------

    print("  [Lunch] Filling supporting slots...")

    for day in range(1, 29):
        cc_entree_id = grid[day]['lunch']['lunch_entree']['cc']
        ac_entree_id = grid[day]['lunch']['lunch_entree']['ac']
        ss_entree_id = grid[day]['lunch']['lunch_entree']['ss']
        cc_entree    = items[cc_entree_id]

        is_burger_day = (cc_entree.get('food_subtype') == 'burger')
        is_chili_day  = (cc_entree_id in CHILI_ITEMS)

        meal_context = {'lunch_entree': cc_entree_id}

        # ---- PRIMARY STARCH ----
        _ens = (cc_entree.get('entree_needs_starch') or '')
        entree_needs_starch_cc = 'cc' in _ens.split('|')
        entree_needs_starch_ac = 'ac' in _ens.split('|')
        entree_needs_starch_ss = 'ss' in _ens.split('|')

        starch_cc = None
        starch_ac = None
        starch_ss = None

        if entree_needs_starch_cc and not is_chili_day:
            starch_cc = pick(
                queue        = queues['cc']['lunch_starch']['primary'],
                stream       = 'cc',
                current_day  = day,
                meal_context = meal_context,
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} lunch_starch'
            )
            if starch_cc is not None:
                starch_avail = (items[starch_cc].get('availability') or '').split('|')
                # AC starch: only if entree_needs_starch includes ac (e.g. burgers have cc|ss only)
                if entree_needs_starch_ac:
                    if 'ac' in starch_avail:
                        starch_ac = starch_cc
                    else:
                        starch_ac = pick(
                            queue        = queues['ac']['lunch_starch']['primary'],
                            stream       = 'ac',
                            current_day  = day,
                            meal_context = {'lunch_entree': ac_entree_id},
                            rules        = rules,
                            items        = items,
                            logs         = logs,
                            slot_label   = f'Day {day} lunch_starch (ac independent)'
                        )
                if entree_needs_starch_ss:
                    if 'ss' in starch_avail:
                        starch_ss = starch_cc
                    else:
                        starch_ss = pick(
                            queue        = queues['ss']['lunch_starch']['primary'],
                            stream       = 'ss',
                            current_day  = day,
                            meal_context = {'lunch_entree': ss_entree_id},
                            rules        = rules,
                            items        = items,
                            logs         = logs,
                            slot_label   = f'Day {day} lunch_starch (ss independent)'
                        )

        if is_chili_day:
            starch_cc = CORN_BREAD
            starch_ac = CORN_BREAD
            starch_ss = CORN_BREAD

        grid[day]['lunch']['lunch_starch'] = {'cc': starch_cc, 'ac': starch_ac, 'ss': starch_ss}
        if starch_cc:
            meal_context['lunch_starch'] = starch_cc

        # ---- SOUP ----
        soup_id = pick(
            queue        = queues['cc']['lunch_soup']['primary'],
            stream       = 'cc',
            current_day  = day,
            meal_context = meal_context,
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} lunch_soup'
        )

        grid[day]['lunch']['lunch_soup']     = {'cc': soup_id, 'ac': soup_id, 'ss': soup_id}
        grid[day]['lunch']['lunch_crackers'] = {'cc': CRACKERS, 'ac': CRACKERS, 'ss': CRACKERS}
        meal_context['lunch_soup'] = soup_id

        # ---- VEGETABLES ----
        if is_burger_day:
            grid[day]['lunch']['lunch_veg'] = {
                'cc': LETTUCE_TOMATO_ONION_GARNISH,
                'ac': LETTUCE_TOMATO_ONION_GARNISH,
                'ss': LETTUCE_TOMATO_ONION_GARNISH,
            }
        else:
            veg_id = pick(
                queue        = queues['cc']['lunch_veg']['primary'],
                stream       = 'cc',
                current_day  = day,
                meal_context = meal_context,
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} lunch_veg'
            )
            grid[day]['lunch']['lunch_veg'] = {'cc': veg_id, 'ac': veg_id, 'ss': veg_id}
            meal_context['lunch_veg'] = veg_id

        # ---- ALTERNATE VEG ----
        # CC: garden salads only.
        # AC: garden salads + crudités (availability flags handle the split).
        # Both pick from their respective pools; sharing happens when the CC pick
        # is also AC-eligible.
        #
        # meal_context must include the primary veg so VS rules (same subtype
        # forbidden) can fire. On burger days the primary veg slot is hardcoded
        # to LETTUCE_TOMATO_ONION_GARNISH rather than picked, so we resolve it here.
        # exclude_items prevents the same item appearing in both veg slots.

        primary_veg_id = (
            LETTUCE_TOMATO_ONION_GARNISH if is_burger_day
            else meal_context.get('lunch_veg')
        )
        veg_alt_context = {'lunch_veg': primary_veg_id} if primary_veg_id else {}

        alt_veg_cc = pick(
            queue         = queues['cc']['lunch_veg_alt']['alternate'],
            stream        = 'cc',
            current_day   = day,
            meal_context  = veg_alt_context,
            rules         = rules,
            items         = items,
            logs          = logs,
            exclude_items = {primary_veg_id} if primary_veg_id else set(),
            slot_label    = f'Day {day} lunch_veg_alt (cc)'
        )

        # Check if AC and SS can share CC's alt veg pick
        alt_veg_cc_avail = (items[alt_veg_cc].get('availability') or '').split('|')
        if 'ac' in alt_veg_cc_avail:
            alt_veg_ac = alt_veg_cc
        else:
            alt_veg_ac = pick(
                queue         = queues['ac']['lunch_veg_alt']['alternate'],
                stream        = 'ac',
                current_day   = day,
                meal_context  = veg_alt_context,
                rules         = rules,
                items         = items,
                logs          = logs,
                exclude_items = {primary_veg_id} if primary_veg_id else set(),
                slot_label    = f'Day {day} lunch_veg_alt (ac)'
            )

        if 'ss' in alt_veg_cc_avail:
            alt_veg_ss = alt_veg_cc
        else:
            alt_veg_ss = pick(
                queue         = queues['ss']['lunch_veg_alt']['alternate'],
                stream        = 'ss',
                current_day   = day,
                meal_context  = veg_alt_context,
                rules         = rules,
                items         = items,
                logs          = logs,
                exclude_items = {primary_veg_id} if primary_veg_id else set(),
                slot_label    = f'Day {day} lunch_veg_alt (ss)'
            )

        grid[day]['lunch']['lunch_veg_alt'] = {'cc': alt_veg_cc, 'ac': alt_veg_ac, 'ss': alt_veg_ss}

        # ---- ALTERNATE ENTRÉE ----
        primary_protein = cc_entree.get('protein_primary')
        alt_entree_cc = pick(
            queue            = queues['cc']['lunch_entree_alt']['alternate'],
            stream           = 'cc',
            current_day      = day,
            meal_context     = {},
            rules            = rules,
            items            = items,
            logs             = logs,
            exclude_proteins = {primary_protein} if primary_protein else set(),
            slot_label       = f'Day {day} lunch_entree_alt'
        )

        alt_cc_avail = (items[alt_entree_cc].get('availability') or '').split('|')
        if 'ac' in alt_cc_avail:
            alt_entree_ac = alt_entree_cc
        else:
            alt_entree_ac = pick(
                queue            = queues['ac']['lunch_entree_alt']['alternate'],
                stream           = 'ac',
                current_day      = day,
                meal_context     = {},
                rules            = rules,
                items            = items,
                logs             = logs,
                exclude_proteins = {items[ac_entree_id].get('protein_primary')} if items[ac_entree_id].get('protein_primary') else set(),
                slot_label       = f'Day {day} lunch_entree_alt (ac independent)'
            )

        if 'ss' in alt_cc_avail:
            alt_entree_ss = alt_entree_cc
        else:
            alt_entree_ss = pick(
                queue            = queues['ss']['lunch_entree_alt']['alternate'],
                stream           = 'ss',
                current_day      = day,
                meal_context     = {},
                rules            = rules,
                items            = items,
                logs             = logs,
                exclude_proteins = {items[ss_entree_id].get('protein_primary')} if items[ss_entree_id].get('protein_primary') else set(),
                slot_label       = f'Day {day} lunch_entree_alt (ss independent)'
            )

        grid[day]['lunch']['lunch_entree_alt'] = {'cc': alt_entree_cc, 'ac': alt_entree_ac, 'ss': alt_entree_ss}

        # ---- ALTERNATE STARCH ----
        alt_starch_cc = None
        alt_starch_ac = None
        alt_starch_ss = None

        if alt_entree_cc == SPANAKOPITA or alt_entree_ac == SPANAKOPITA or alt_entree_ss == SPANAKOPITA:
            alt_starch_cc = PITA_BREAD
            alt_starch_ac = PITA_BREAD
            alt_starch_ss = PITA_BREAD

        grid[day]['lunch']['lunch_starch_alt'] = {'cc': alt_starch_cc, 'ac': alt_starch_ac, 'ss': alt_starch_ss}

        # ---- DESSERT ----
        dessert_cc = pick(
            queue        = queues['cc']['lunch_dessert']['primary'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} lunch_dessert (cc)'
        )

        dessert_avail = (items[dessert_cc].get('availability') or '').split('|')
        if 'ac' in dessert_avail:
            dessert_ac = dessert_cc
        else:
            dessert_ac = pick(
                queue        = queues['ac']['lunch_dessert']['primary'],
                stream       = 'ac',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} lunch_dessert (ac independent)'
            )

        if 'ss' in dessert_avail:
            dessert_ss = dessert_cc
        else:
            dessert_ss = pick(
                queue        = queues['ss']['lunch_dessert']['primary'],
                stream       = 'ss',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} lunch_dessert (ss independent)'
            )

        grid[day]['lunch']['lunch_dessert'] = {'cc': dessert_cc, 'ac': dessert_ac, 'ss': dessert_ss}

        # ---- JUICE (CC, AC, and SS) ----
        juice_id = juice_order[(day - 1 + 1) % 3]
        grid[day]['lunch']['lunch_juice'] = {'cc': juice_id, 'ac': juice_id, 'ss': juice_id}


# ============================================================
# SECTION 8: BREAKFAST FILL
# ============================================================

MILK = 'MILK'


def fill_breakfast(grid, queues, day_meta, items, rules, logs, juice_order):
    """
    Fills all breakfast slots for all 28 days.

    Breakfast is filled day by day — no two-pass split needed because
    there are no cross-day breakfast constraints that require advance
    placement.

    Fill order per day:
        milk → juice (CC only) → fruit → entrée
        → cereal primary → cereal alternate → starch → starch alt

    CC/AC sharing: CC picks first; AC shares if the item is available
    to AC, otherwise AC picks independently. Fruit pools are identical
    so AC always shares the CC pick.

    Cereal: CC always picks hot-primary / cold-alt (pools enforce this).
    AC alternation is day-of-week driven — Tue/Thu/Sat are flipped
    (cold cereal primary, hot alt); all other days match CC (hot primary,
    cold alt). This matches CBORD's per-day-of-week ticket printing.

    Starch dedup: primary and alt starch pools overlap on a few toast /
    English muffin items. exclude_items prevents the same item appearing
    in both slots on the same day.
    """

    # AC_FLIPPED_DAYS must match the same constant used in fill_supper.
    # Tue/Thu/Sat (dow 1,3,5): cold cereal = primary, hot = alternate.
    # Mon/Wed/Fri/Sun (dow 0,2,4,6): hot cereal = primary, cold = alternate.
    AC_FLIPPED_DAYS = {1, 3, 5}

    for day in range(1, 29):
        ac_cereal_flipped = day_meta[day]['day_of_week'] in AC_FLIPPED_DAYS

        # ---- MILK (fixed, all streams) ----
        grid[day]['breakfast']['breakfast_milk'] = {'cc': MILK, 'ac': MILK, 'ss': MILK}

        # ---- JUICE (CC, AC, and SS) ----
        juice_id = juice_order[(day - 1 + 0) % 3]
        grid[day]['breakfast']['breakfast_juice'] = {'cc': juice_id, 'ac': juice_id, 'ss': juice_id}

        # ---- FRUIT (CC, AC, and SS share — pools are identical) ----
        fruit_id = pick(
            queue        = queues['cc']['breakfast_fruit']['primary'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} breakfast_fruit'
        )
        grid[day]['breakfast']['breakfast_fruit'] = {'cc': fruit_id, 'ac': fruit_id, 'ss': fruit_id}

        # ---- ENTRÉE ----
        # CC picks first; AC and SS share if available, else pick independently.
        cc_entree_id = pick(
            queue        = queues['cc']['breakfast_entree']['primary'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} breakfast_entree (cc)'
        )
        cc_avail = (items[cc_entree_id].get('availability') or '').split('|')
        if 'ac' in cc_avail:
            ac_entree_id = cc_entree_id
        else:
            ac_entree_id = pick(
                queue        = queues['ac']['breakfast_entree']['primary'],
                stream       = 'ac',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} breakfast_entree (ac independent)'
            )
        if 'ss' in cc_avail:
            ss_entree_id = cc_entree_id
        else:
            ss_entree_id = pick(
                queue        = queues['ss']['breakfast_entree']['primary'],
                stream       = 'ss',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} breakfast_entree (ss independent)'
            )
        grid[day]['breakfast']['breakfast_entree'] = {'cc': cc_entree_id, 'ac': ac_entree_id, 'ss': ss_entree_id}

        # ---- CEREAL PRIMARY ----
        # CC always picks hot cereal. AC derives with flip logic. SS follows CC.
        cc_cereal_hot_id = pick(
            queue        = queues['cc']['breakfast_cereal_hot']['primary'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} breakfast_cereal_hot (cc)'
        )

        # ---- CEREAL ALTERNATE ----
        cc_cereal_cold_id = pick(
            queue        = queues['cc']['breakfast_cereal_cold_alt']['alternate'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} breakfast_cereal_cold_alt (cc)'
        )

        # AC swaps on flip days; SS always follows CC (hot primary, cold alt)
        if not ac_cereal_flipped:
            ac_cereal_primary_id = cc_cereal_hot_id
            ac_cereal_alt_id     = cc_cereal_cold_id
        else:
            ac_cereal_primary_id = cc_cereal_cold_id
            ac_cereal_alt_id     = cc_cereal_hot_id

        grid[day]['breakfast']['breakfast_cereal_hot'] = {
            'cc': cc_cereal_hot_id,
            'ac': ac_cereal_primary_id,
            'ss': cc_cereal_hot_id,
        }
        grid[day]['breakfast']['breakfast_cereal_cold_alt'] = {
            'cc': cc_cereal_cold_id,
            'ac': ac_cereal_alt_id,
            'ss': cc_cereal_cold_id,
        }

        # ---- PRIMARY STARCH ----
        # CC picks; AC and SS share if available, else pick independently.
        cc_starch_id = pick(
            queue        = queues['cc']['breakfast_starch']['primary'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            slot_label   = f'Day {day} breakfast_starch (cc)'
        )
        starch_avail = (items[cc_starch_id].get('availability') or '').split('|')
        if 'ac' in starch_avail:
            ac_starch_id = cc_starch_id
        else:
            ac_starch_id = pick(
                queue        = queues['ac']['breakfast_starch']['primary'],
                stream       = 'ac',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} breakfast_starch (ac independent)'
            )
        if 'ss' in starch_avail:
            ss_starch_id = cc_starch_id
        else:
            ss_starch_id = pick(
                queue        = queues['ss']['breakfast_starch']['primary'],
                stream       = 'ss',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                slot_label   = f'Day {day} breakfast_starch (ss independent)'
            )
        grid[day]['breakfast']['breakfast_starch'] = {'cc': cc_starch_id, 'ac': ac_starch_id, 'ss': ss_starch_id}

        # ---- ALT STARCH ----
        cc_starch_alt_id = pick(
            queue        = queues['cc']['breakfast_starch_alt']['alternate'],
            stream       = 'cc',
            current_day  = day,
            meal_context = {},
            rules        = rules,
            items        = items,
            logs         = logs,
            exclude_items = {cc_starch_id},
            slot_label   = f'Day {day} breakfast_starch_alt (cc)'
        )
        starch_alt_avail = (items[cc_starch_alt_id].get('availability') or '').split('|')
        if 'ac' in starch_alt_avail:
            ac_starch_alt_id = cc_starch_alt_id
        else:
            ac_starch_alt_id = pick(
                queue        = queues['ac']['breakfast_starch_alt']['alternate'],
                stream       = 'ac',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                exclude_items = {ac_starch_id},
                slot_label   = f'Day {day} breakfast_starch_alt (ac independent)'
            )
        if 'ss' in starch_alt_avail:
            ss_starch_alt_id = cc_starch_alt_id
        else:
            ss_starch_alt_id = pick(
                queue        = queues['ss']['breakfast_starch_alt']['alternate'],
                stream       = 'ss',
                current_day  = day,
                meal_context = {},
                rules        = rules,
                items        = items,
                logs         = logs,
                exclude_items = {ss_starch_id},
                slot_label   = f'Day {day} breakfast_starch_alt (ss independent)'
            )
        grid[day]['breakfast']['breakfast_starch_alt'] = {
            'cc': cc_starch_alt_id,
            'ac': ac_starch_alt_id,
            'ss': ss_starch_alt_id,
        }


# ============================================================
# SECTION 9: MAIN GENERATE FUNCTION
# ============================================================

def generate(data, seed=42):
    """
    Fills a 28-day menu grid and returns it along with the violation log.

    Parameters:
        data — the bundle returned by load.py
        seed — integer seed for reproducible randomness

    Returns:
        grid — 28-day dict of filled menu slots
        logs — dict with two keys:
                 'violations' — list of real rule breaks the RD should review
                 'info'       — list of routine generator decisions
    """
    print(f"Generating menu with seed={seed} ...")

    # Unpack the data bundle
    items    = data['items']
    pools    = data['pools']
    slots    = data['slots']
    rules    = data['rules']
    # variants are used by the renderer for Kel/Edm substitutions — not needed here

    # Seed the random number generator
    # Using random.Random() rather than the global random module so this
    # generator never interferes with anything else using random elsewhere.
    rng = random.Random(seed)

    # Juice rotation — fixed offset pattern so no meal repeats the next day
    # and no two meals on the same day get the same juice.
    # The order is shuffled once per seed, then rotated by meal:
    #   Breakfast: juice_order[(day-1 + 0) % 3]
    #   Lunch:     juice_order[(day-1 + 1) % 3]
    #   Supper:    juice_order[(day-1 + 2) % 3]
    JUICE_IDS = ['APPLE_JUICE', 'CRANBERRY_JUICE', 'ORANGE_JUICE']
    juice_order = rng.sample(JUICE_IDS, 3)

    # Initialize the grid and logs
    grid          = build_empty_grid()
    logs          = {'violations': [], 'info': []}

    # Pre-compute fixed day facts (week, day of week, Fridays, Chef Special days)
    day_meta = build_day_metadata(data.get('cycle_events'))

    # Build queues for every pool
    # Gap and max_per_cycle values are read from the database via slots and items
    queues = build_queues(pools, slots, rng, items)

    # --------------------------------------------------------
    # SUPPER (Passes 1 + 2)
    # --------------------------------------------------------
    fill_supper(grid, queues, day_meta, items, rules, logs, juice_order)

    # --------------------------------------------------------
    # LUNCH (Passes 3 + 4)
    # --------------------------------------------------------
    fill_lunch(grid, queues, day_meta, items, rules, logs, juice_order)

    # --------------------------------------------------------
    # BREAKFAST (Pass 5)
    # --------------------------------------------------------
    fill_breakfast(grid, queues, day_meta, items, rules, logs, juice_order)

    # Summary
    fish_fridays = sum(
        1 for day in range(1, 29)
        if day_meta[day]['is_friday']
        and grid[day]['supper'].get('supper_entree', {}).get('cc') is not None
        and items.get(
            grid[day]['supper'].get('supper_entree', {}).get('cc'), {}
        ).get('protein_primary') == 'fish'
    )

    print(f"  ✅ 28-day grid filled")
    print(f"  🐟 Fish Fridays: {fish_fridays}/4")

    if logs['violations']:
        print(f"\n--- ⚠️  VIOLATIONS ({len(logs['violations'])}) — RD review recommended ---")
        for note in logs['violations']:
            print(f"  ⚠️  {note}")
    else:
        print(f"  ✅ No violations")

    if logs['info']:
        print(f"\n--- ℹ️  INFO ({len(logs['info'])}) — routine generator decisions ---")
        for note in logs['info']:
            print(f"  ℹ️  {note}")

    return grid, logs


# ============================================================
# RUN
# ============================================================

if __name__ == "__main__":
    from load import load, DATABASE_FILE, SEED
    data = load(DATABASE_FILE)
    if data:
        grid, logs = generate(data, seed=SEED)
