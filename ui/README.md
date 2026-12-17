# RoleProof UI

Plain React + Vite + Tailwind CSS 4 screens for the local RoleProof UI server (`src/server/http.ts`).
All requests are same-origin `/api/...`; the session cookie is set by the one-time `?token=` link.

## Screens

- Live grid (`screens/live/`) — routes × actors grid, icon + text status per cell (never color alone),
  detail dialog with verdict, reason codes, observations and screenshot.
- Policy editor (`screens/policy/`) — allow/deny per route × actor and marker per route. Saving writes a
  policy draft and voids approval; approval stays in `roleproof approve`.
- Compare (`screens/compare/`) — fixed, regressed, changed, new, removed, unchanged between two runs.
- Record mode (`?record=1`, `screens/record/`) — a 1080×1920 logical canvas scaled to the window
  (TikTok safe areas kept empty: 220 top, 360 bottom, 160 right).

DEMO, REPLAY and PRELIMINARY labels stay visible whenever the condition holds.

## Commands

```bash
npm run typecheck:ui   # from the repo root
npm run build:ui       # -> dist/ui, served by roleproof demo --live / run --live / replay
npm run dev:ui         # Vite dev server proxying /api to ROLEPROOF_API (default http://127.0.0.1:4400)
```

Data types are mirrored in `src/types.ts` from `src/shared/types.ts` and `src/server/http.ts`; keep
both in sync.
