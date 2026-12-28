---
# jj-cal-x4pz
title: Permission checks on task and list item edits
status: completed
type: bug
priority: high
created_at: 2026-12-27T07:22:57Z
updated_at: 2026-12-27T07:22:57Z
parent: jj-cal-o6bu
---

Any signed-in user could change items on lists that weren't shared with them, or were shared view-only, by submitting the item's ID.

## Summary of Changes

- Task handlers check editor access on the list that owns the item. Guards are in `src/lib/server/list-access.ts`.
- Item queries take the checked list ID and only match items in that list, so an item ID from another list does nothing.
- Reordering tasks across lists moves the editable ones and leaves view-only ones alone.
- Writes to an already-deleted item are a no-op, so offline replays don't fail.
- The Tasks page shows view-only tasks without edit controls, and leaves view-only lists out of the list picker.

Not covered: reordering the lists themselves (`reorderListsCmd`) doesn't check access.
