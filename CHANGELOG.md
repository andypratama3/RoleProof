# Changelog

## 0.1.0 — unreleased

- Deterministic verdict engine (13 rules, outcome mapping, positive control, PRELIMINARY labelling).
- Browser engine: isolated context per actor, form login with identity checks before and after,
  network guard + per-context proxy, canary detection in DOM and same-origin responses, masked
  screenshots, cancellation, atomic run.json.
- Navigation no longer depends on `networkidle`: dashboards that poll or hold an SSE/WebSocket
  connection now load instead of timing out. RoleProof waits for the DOM, then for the marker/deny
  text up to `execution.markerTimeoutMs` (default 3000 ms), and waits for a `fetch`-based login
  request to finish before verifying identity.
- `roleproof doctor` warns when `login.path` is missing from `access.loginPaths`, because a login
  redirect would then be reported as REVIEW instead of DENY.
- KelasKu demo (vulnerable and fixed) with golden tests; security tests S01–S12.
- CLI: demo, run (`--live`, `--from`, `--only-failed`), report, approve, doctor, init, discover,
  compare, clean, mcp, skill-install; `--json` output; exit codes 0–4.
- Reports: DOCX (Indonesian and English), standalone HTML, fix-prompt.md.
- Live grid UI with cell detail, record mode (9:16) and policy draft editor.
- Discovery: `auto` stack detection plus Laravel (`route:list`), Next.js App Router and Pages Router,
  Node routers (Express with mounted routers, Hono `basePath`, Fastify `route`/`register`, Koa Router,
  NestJS controllers) parsed from source, OpenAPI/Swagger documents, and manual lists.
- Live UI: route filter, "only findings" toggle, next-finding navigation, plain-text evidence copy,
  compare route labels from the runs themselves, and a report panel that builds the DOCX/HTML/fix
  prompt from the run on screen.
- MCP server (7 tools, no approval tool), agent skill, Claude Code plugin manifests.
- `run.json` now records route names, paths and kinds, so reports and the UI need only the run.
- Live UI server: `127.0.0.1` with a random port, one-time token moved into an HttpOnly
  SameSite=Strict cookie, Host/Origin checks, CSP; late or reconnecting browsers receive the full grid.
- `roleproof replay [run-id]`; `--no-open` for `demo --live`, `run --live` and `replay`.
- Policy editor in the UI saves drafts only (voids approval); compare screen.
- `roleproof doctor` launches headless Chromium instead of only checking a file path; a missing
  browser is reported as a config error (exit 3) and the run is saved as `failed`.
- `npm run build` compiles the CLI/MCP server to `dist/src` and builds the UI; `bin` entry added.
- Packaged runtime fix: `playwright` moved to `dependencies` so the installed tarball can run
  `roleproof demo` without the dev tree.
- `--only-failed` re-tests everything when the previous run used a different policy or target, and
  copies carried screenshots (hash-verified) into the new run directory so reports stay complete.
- CLI: unknown run id exits 3 with `Run not found` instead of an internal error; `clean --keep`
  rejects non-numeric values; `discover --write` no longer overwrites an unreadable policy;
  `report --out` resolves relative to `-C`; `init --force` tightens `.env.roleproof` to 0600.
- UI server: malformed percent-encoding on `/api/evidence` returns 404, and `/api/compare` returns
  404 for a missing run.
- Engine robustness: a malformed `CONNECT` authority is blocked (`INVALID_URL`) instead of
  crashing the proxy; upstream hop-by-hop headers (incl. `transfer-encoding`) are stripped.
- Screenshot names are injective (`~XX` escaping), so actor ids that differ only in punctuation no
  longer overwrite each other's files; a failed navigation skips the screenshot with a stated
  limitation and continues on a fresh page in the same session (one unreachable route no longer
  invalidates every later route).
- `--only-failed` re-tests previously untested (NOT_TESTED) cells instead of carrying them forever;
  session-lost and positive-control verdict rewrites are pushed to live clients.
- Observation failures (page crash mid-read, oversized/undecodable response body) report an
  incomplete or target-error cell instead of failing the whole run.
- MCP `write_draft` maps invalid YAML to a config error; `init` creates a missing project root.
- Bug log in `docs/BUG-LOG.md` (B01–B12) with proof per fix and known gaps; regression tests for
  injective screenshot names, failed-navigation recovery, untested-cell re-runs, positive-control
  live publishing and `init` on a missing root.
