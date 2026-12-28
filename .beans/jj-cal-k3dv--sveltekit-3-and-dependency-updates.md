---
# jj-cal-k3dv
title: Update all dependencies, including SvelteKit 3
status: completed
type: task
priority: normal
created_at: 2026-12-28T19:40:00Z
updated_at: 2026-12-28T20:20:00Z
---

Update every dependency, majors included. See the "Data, optimistic UI, and offline" section of CLAUDE.md for the patterns SvelteKit 3 needs.

## Held back

- `@sveltejs/adapter-cloudflare` 10: depends on release-candidate Cloudflare packages, and replaces `wrangler.jsonc` and `wrangler deploy` with a new config file and CLI.
- `typescript` 7: `typescript-eslint` only supports versions below 6.1.
- `magicast` 0.6: the PWA plugin needs 0.5.

## Follow-ups

- `class:` directives and `{@const}` are deprecated in Svelte (still work). `npx sv migrate const` handles the second.
