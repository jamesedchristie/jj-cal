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
- **Week view:** seven days, any number of dinners a day, as a saved meal or free text ("Leftovers"). Step back through earlier weeks for history.
- **Saved meals:** a name and ingredients, with when it was last planned. The picker lists the longest-ago ones first.
- **Add ingredients to the list:** covers today onwards in the week being viewed. Skips what's on the list, un-ticks a completed item rather than duplicating it, and uses the remembered order (jj-cal-k3sr). Items ticked off in the last 5 days start unticked.
- Plan entries keep their own title, so deleting a meal doesn't change past weeks.
- Works offline through the command queue. Migration 0019.

## Not done yet

- Quantities: ingredients are plain text and matched by name, so "Onions" and "2 onions" are different items.
- Changing the plan doesn't update the list. Adding is a one-off action.
