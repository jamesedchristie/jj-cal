---
# jj-cal-k3sr
title: Remember item order in lists, and touch-friendly sort mode
status: completed
type: feature
priority: normal
created_at: 2026-12-27T07:16:23Z
updated_at: 2026-12-27T07:16:23Z
parent: jj-cal-o6bu
---

Groceries get arranged in the order of a lap around the supermarket, from scratch, every week. Items should go back to where they were last time. Dragging is also painful on a phone: the handle is tiny and touchy.

## Summary of Changes

- Each non-todo list remembers item names in the order they were last dragged into (`list.item_order`, migration 0018). It survives items being completed or deleted.
- Adding an item, picking a suggestion, or un-ticking a completed item puts it in its remembered spot. Unknown items go to the bottom until they're dragged somewhere.
- Logic is in `src/lib/item-order.ts`, shared by the server and the optimistic client.
- Names match exactly apart from case and spacing: "Milk" and "2x Milk" are different items.
- Sort mode on the list page: big rows, hold anywhere to drag, handle grabs instantly, swipe still scrolls. The small inline handle is now desktop-only on this page.
- Drag handles everywhere no longer have a start delay, which was cancelling drags.

**Deploying:** apply migration 0018 before the new code goes live.
