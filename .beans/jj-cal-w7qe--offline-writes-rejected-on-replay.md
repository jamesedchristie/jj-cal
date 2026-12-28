---
# jj-cal-w7qe
title: Offline writes rejected with a 405 on reconnect
status: completed
type: bug
priority: high
created_at: 2026-12-27T07:16:23Z
updated_at: 2026-12-27T07:16:23Z
parent: jj-cal-wpfq
---

Every form write queued offline failed when replayed. The queue sent `Accept: */*`, which SvelteKit treats as a JSON page action rather than a remote form post.

## Summary of Changes

- Replay sends `Accept: text/html`.
- The list page waits for refreshed data before releasing its optimistic overrides.

The tasks, lists index, budget and calendar stores still release overrides before the refresh lands, so they may flicker briefly on reconnect.
