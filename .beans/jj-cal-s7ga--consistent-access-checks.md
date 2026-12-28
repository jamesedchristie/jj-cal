---
# jj-cal-s7ga
title: Consistent access checks
status: completed
type: task
priority: high
created_at: 2026-12-28T20:30:00Z
updated_at: 2026-12-28T20:50:00Z
---

- Remote functions use `requireUser()`; see CLAUDE.md.
- The invite token is sent with sign-up and validated there.
- Share and list-order updates are scoped to the list and user they belong to.

Calendars and the budget are shared by the whole household by design, so any signed-in user can edit them.
