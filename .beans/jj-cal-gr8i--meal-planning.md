---
# jj-cal-gr8i
title: Meal Planning
status: in-progress
type: epic
created_at: 2026-04-12T06:19:50Z
updated_at: 2026-12-27T19:15:58Z
parent: jj-cal-wpfq
---

Weekly dinner planner, link meals to shopping lists, saved meal ideas.

## Summary of Changes

First version, for trying out. Open it from "Dinners" on a shopping list.

- **Belongs to a shopping list**, so whoever shares the list shares the plan. This replaced the draft idea of sharing meals separately.
- **A plan is a list of dinners** with its own start day, not a page of the calendar. A new plan has 7 days, and days can be added (up to 28) or removed from the end. Moving the start day moves every dinner with it.
- Each day takes a saved meal or free text ("Leftovers"). Step back through earlier plans for history.
- **Saved meals:** a name and ingredients, with when it was last planned. The picker lists the longest-ago ones first.
- **Add ingredients to the list:** covers the whole plan. Skips what's on the list, un-ticks a completed item rather than duplicating it, and uses the remembered order (jj-cal-k3sr). Items ticked off in the last 5 days, or only needed for days gone by, start unticked.
- Dinners keep their own title, so deleting a meal doesn't change past plans.
- Works offline through the command queue. Migrations 0019 and 0020 (0020 turns 0019's dated entries into plans).

## Not done yet

- Moving a dinner to another day in the plan. For now, remove it and add it again.
- Quantities: ingredients are plain text and matched by name, so "Onions" and "2 onions" are different items.
- Changing the plan doesn't update the list. Adding is a one-off action.
