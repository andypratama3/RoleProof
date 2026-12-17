# RoleProof — quick start

Requires Node.js ≥ 22.18 and headless Chromium.

```bash
npm install
npx playwright install chromium
npm run build          # dist/src (CLI + MCP) and dist/ui (live grid)
```

## Demo

```bash
npm run roleproof -- demo            # KelasKu, intentionally vulnerable: 42 OK, 7 LEAK, 1 BLOCKED (exit 1)
npm run roleproof -- demo --fixed    # patched version: 50 OK (exit 0)
npm run roleproof -- demo --live     # same run, streamed into the live grid
npm run roleproof -- report          # DOCX (ID + EN), HTML, fix-prompt.md for the latest run
npm run roleproof -- replay          # replay the latest run in the grid (labelled REPLAY)
```

`npm run roleproof -- …` runs the TypeScript sources directly. After `npm run build` the same
commands work as `node dist/src/cli/index.js …`, or as `roleproof …` once the package is installed
with `npm pack` + `npm install -g ./roleproof-0.1.0.tgz`.

The live grid and replay run on `127.0.0.1` with a random port. The terminal prints a one-time link
(`http://127.0.0.1:<port>/?token=…`); the token is moved into an HttpOnly cookie and removed from the
address bar. `--no-open` prints the link without opening a browser. Add `?record=1` to the URL for the
9:16 recording layout.

Reports are written to `.roleproof/runs/<run-id>/report/`:
`report-id.docx`, `report-en.docx`, `report-id.html`, `report-en.html`, `fix-prompt.md`.

## Your own app

```bash
npm run roleproof -- init       # config, policy, .env.roleproof, .gitignore entries
npm run roleproof -- doctor     # PASS / WARN / FAIL with fixes
npm run roleproof -- approve    # human approval in an interactive terminal
npm run roleproof -- run --live
```

Full guide: [docs/README-EN.md](docs/README-EN.md) · [docs/README-ID.md](docs/README-ID.md).
Security model: [SECURITY.md](SECURITY.md).

## Development checks

```bash
npm run typecheck && npm run typecheck:ui && npm run lint && npm run format:check
npm test                          # unit, integration, golden, security (needs Chromium)
npm run build                     # dist/src (CLI, MCP) + dist/ui
```

## Troubleshooting

- `Live UI is not built` — run `npm run build:ui`.
- `Playwright Chromium is not installed` — run `npx playwright install chromium`; `roleproof doctor`
  launches it to check.
- `Open the link printed by RoleProof` (HTTP 401) — open the full link with `?token=` from the
  terminal; each server start creates a new token.
- `Run not found` (exit 3) — the run id does not exist under `.roleproof/runs/`; `roleproof replay`
  and `roleproof report` use the latest run when no id is given.
