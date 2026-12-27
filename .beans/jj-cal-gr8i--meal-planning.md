---
# jj-cal-gr8i
title: Meal Planning
status: todo
type: epic
created_at: 2026-04-12T06:19:50Z
updated_at: 2026-12-27T07:16:23Z
parent: jj-cal-wpfq
---

Weekly dinner planner, link meals to shopping lists, saved meal ideas.

## Proposed design (draft, not agreed)

**Idea:** a meal is a named group of grocery items. Plan the week's dinners, then turn the plan into the grocery list.

### Data

- `meal`: name, owner. Shared through `resource_share` like lists.
- `meal_item`: meal, text. Plain text, same as list items.
- `meal_plan_entry`: date, and either a meal or free text ("Leftovers", "Out").

### Flow

1. Week view with seven dinner slots. Tap one to pick a saved meal or type a new one.
2. "Add to groceries" shows every ingredient for the week, ticked. Untick what's already in the cupboard, then confirm.
3. Items go onto the chosen shopping list, skipping any already on it (compare with `itemKey`), and land in supermarket order via the remembered order (jj-cal-k3sr).

### Suggested first slice

Saved meals plus "add this meal to the list" from the shopping list page. Useful by itself, and tests the idea before building the week view.

### Open questions

- Quantities: ignore, or combine "2 onions" + "1 onion"? Suggest ignoring at first.
- Where does it live? The bottom nav already has four tabs.
- If the plan changes after the list is made, should the list update? Suggest not: adding is a one-off action.
