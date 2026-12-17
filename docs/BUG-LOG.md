# Bug log

Progress of defects found while hardening RoleProof. One row per defect: what broke, where it was
fixed, and how it was proven. Add a row before fixing; flip `Status` only after the check passes.

Status: `FIXED` = fixed and verified, `OPEN` = reproduced but not fixed, `GAP` = suspected area with
no reproduction yet.

## 0.1.0 — 2026-12-17

| ID | Status | Area | Symptom | Fix | Proof |
|---|---|---|---|---|---|
| B01 | FIXED | `src/engine/proxy.ts:85` | A malformed `CONNECT` authority (`CONNECT [::1 HTTP/1.1`) threw inside the event handler and crashed the whole Node process mid-run. | Parse the authority inside `try`; block with `INVALID_URL`. | `tests/integration/proxy.test.ts` |
| B02 | FIXED | `src/engine/proxy.ts:17,66` | Upstream hop-by-hop headers (`transfer-encoding`, `connection`, …) were forwarded verbatim, so the proxy could double-frame the body. | Strip hop-by-hop headers from upstream responses too. | No direct test (G03) |
| B03 | FIXED | `src/engine/screenshot.ts:14` | Non-safe characters collapsed to `_`, so actors `a/b` and `a_b` wrote the same screenshot file; the second overwrote the first and the stored sha256 no longer matched. | Injective `~XX` byte escaping. | `engine.test.ts` "gives actor ids that differ only in punctuation distinct screenshot files" |
| B04 | FIXED | `src/engine/browser.ts:100`, `src/engine/runner.ts:331` | After a failed navigation (timeout, blocked redirect) Chromium stayed on its error page and rejected every later `goto` ("interrupted by another navigation"), so one unreachable route turned every following route of that actor into `SESSION_INVALID`. | `resetPage()` creates a fresh page in the same context (cookies kept); the runner calls it after a load failure and skips the misleading screenshot with a stated limitation. | `engine.test.ts` "skips the screenshot and says why when the page did not load" |
| B05 | FIXED | `src/engine/browser.ts:89` | The page created by `resetPage()` was closed immediately by the popup guard, because the guard only recognised the original page. | `resetting` flag suppresses popup handling while the replacement page is created. | Same test as B04 (the run reaches the next route) |
| B06 | FIXED | `src/engine/runner.ts:227` | `--only-failed` carried over prior cells whose verdict was `null` (cancelled/untested), so those cells stayed `NOT_TESTED`/`CANCELLED` forever even though policy, actors and target were unchanged. | Carry only cells with `prior.verdict !== null`; everything else is tested again. | `engine.test.ts` "re-tests a carried cell that the previous run never tested" |
| B07 | FIXED | `src/engine/runner.ts:182` | If one actor lane threw, `Promise.all` rejected immediately while other lanes kept running, and the caller closed the browser underneath them. | `Promise.allSettled`, then rethrow the first rejection. | `npm run lint` + full suite (no assertion pins the pool wait; G06) |
| B08 | FIXED | `src/engine/runner.ts:360,399` | Session-lost and positive-control rewrites changed `run.json` but never reached live clients, so the grid showed the old verdict until the run ended. | Publish rewritten cells through `onCell` when the outcome or reason changed. | `engine.test.ts` "publishes positive-control rewrites to live clients" (positive-control path); session-lost path G05 |
| B09 | FIXED | `src/engine/observer.ts:22,99` | `page.content()`, marker/deny-text checks and response body reads were outside `try`, so a crash or a disposed response rejected the whole run instead of one cell. | Wrap post-navigation collection and response scanning; return `incomplete` / set `errorMessage`. | Full suite (no regression); direct crash simulation still a GAP (G01) |
| B10 | FIXED | `src/mcp/tools.ts:102` | Invalid YAML in `roleproof_write_draft` surfaced as an internal error (exit 4 semantics) instead of a config error. | Catch the YAML parse error and throw `ConfigError`. | `mcp.test.ts` malformed-YAML assertions in "write_draft validates, saves, and deletes the approval record" |
| B11 | FIXED | `src/mcp/tools.ts:131,163` | The `active` map kept finished runs forever and stored their error inline. | Delete the entry on settle, keep errors in a separate `errors` map. | No direct test (G04) |
| B12 | FIXED | `src/cli/commands/init.ts:108` | `roleproof init -C missing-dir` failed with ENOENT instead of creating the project root. | `mkdir(root, { recursive: true })` before writing files. | `cli.test.ts` "init creates a project root that does not exist yet" |
| B13 | FIXED | `src/engine/proxy.ts:66` | Upstream chunked replies forwarded `transfer-encoding` + `connection` verbatim, so the proxy could double-frame a response body (B02 had no test). | Hop-by-hop headers are stripped before re-framing. | `proxy.test.ts` "re-frames a chunked upstream response with a single transfer-encoding header" |
| B14 | FIXED | `src/engine/runner.ts:385` | Session-lost rewrites were written to `run.json` and `onCell` without a publishing assertion (B08 only checked outcomes). | Runner publishes every rewritten cell to `onCell`. | `S09-session-invalid.test.ts` "publishes the session-lost rewrite of every tested cell to live clients" |
| B15 | FIXED | `ui/src/screens/policy/PolicyScreen.tsx:147` | Clicking **Reload** while reload failed kept the stale policy mounted: `loadError` was never rendered when `policy !== null`, so a failed reload was silent. | Reload clears `policy`/`draft`/`save` before refetching, so loading and error states render. | `npm run typecheck:ui`, `lint`, UI smoke; failure path manual review |
| B16 | FIXED | `ui/src/screens/compare/CompareScreen.tsx:105` | **Refresh list** failure after a successful first load stored `runsError` but rendered nothing (error UI only existed for `runs === null`). | Alert banner above the picker whenever `runsError !== null`. | `npm run typecheck:ui`, `lint`, UI smoke |
| B17 | FIXED | `ui/src/screens/record/RecordScreen.tsx:238` | Record grid always declared 6 row tracks (`ROUTES_PER_PAGE`); the last route page with fewer routes left empty rows below the cells. | `repeat(max(routes.length, 1), minmax(0, 1fr))`; rows fill the safe area on every page. | Playwright record geometry: last row bottom 1354, main bottom 1560, no scroll overflow |
| B18 | FIXED | `ui/src/screens/live/AccessGrid.tsx:247` | The table carried `role="grid"` without row/gridcell roles (invalid ARIA, breaks table semantics for AT). | Removed `role="grid"`; native table lands keep `th scope` and roving tabindex on cell buttons. | UI smoke: table role null, arrow/Home/End focus movement, Enter opens detail, Escape closes |
| B19 | FIXED | `ui/src/screens/compare/CompareScreen.tsx:439` | An unknown run id fell back to policy status `'approved'`, so a deleted/older run could be shown as approved. | Fallback is `'preliminary'` (fail-safe label). | `npm run typecheck:ui`, `lint`, UI smoke |
| B20 | FIXED | `src/engine/session.ts:44,88`, `src/engine/observer.ts:73`, `src/cli/commands/doctor.ts:46` | Any dashboard that polls or keeps an SSE/WebSocket connection open never reaches `networkidle`, so login timed out (session marked invalid → every cell `REVIEW/SESSION_INVALID`) and every route timed out (`TARGET_ERROR`). A client-side `fetch` login also left the session request in flight with only `domcontentloaded`. | Navigate with `domcontentloaded`; wait bounded for the marker/deny text (`execution.markerTimeoutMs`, default 3000); best-effort `settleNetwork` (bounded, non-fatal) for login and canary routes only. | Scenario scripts: polling dashboard 294 ms `ALLOW`, delayed client-render dashboard 1582 ms `ALLOW`, delayed-`fetch` SPA login → both routes `ALLOW/MARKER_VISIBLE`; golden B2 (canary over network) still passes; full suite 257 passed |
| B21 | FIXED | `src/config/validator.ts:16` | `login.path` omitted from `access.loginPaths` was silently accepted, so a redirect to the login page yielded `REVIEW/NO_EVIDENCE` instead of `DENY/LOGIN_REDIRECT`. | `validateProject` returns a warning naming the mismatch. | Full suite 257 passed |
| B22 | FIXED | `src/config/schema.ts:83` | `execution` had no knob for how long client-rendered pages may take to paint evidence; 3 s was implicit. | Optional `execution.markerTimeoutMs` (default 3000 when omitted); strict schema keeps existing configs valid. | Full suite 257 passed |

## Gaps closed

| ID | Was | Now proven by |
|---|---|---|
| G01 | No test forced `page.content()` / `isTextVisible` to throw (B09). | `tests/unit/observer.test.ts`: a page whose `content()` throws yields `TARGET_ERROR` data instead of rejecting the run. |
| G03 | No test asserted proxy response-header filtering (B02). | `tests/integration/proxy.test.ts`: chunked upstream yields one `transfer-encoding` and an intact body. |
| G04 | No automated MCP `roleproof_run` → `roleproof_get_run` cycle (B11). | `tests/integration/mcp.test.ts` "MCP full run cycle": run, poll to `completed`, 1/1 cells, export report. |
| G05 | Session-lost rewrite had no `onCell` assertion (B08). | `tests/security/S09-session-invalid.test.ts`: every tested cell republished `REVIEW/SESSION_INVALID`. |
| G06 | No test made one actor lane throw (B07). | `tests/unit/runner-pool.test.ts`: a throwing lane stops taking items, the survivor drains the queue, rejection surfaces after. |
| G02 | UI smoke stale after `ui/src` changes. | Playwright smoke rerun at 1440/1024/390 px plus record mode (see `EVIDENCE.md`). |

## Known gaps

None open. New suspected areas get a row here with the reproduction that is missing.

## How to re-verify

```bash
npm run typecheck && npm run typecheck:ui
npm run lint && npx prettier --check .
npx vitest run
npm run build
node dist/src/cli/index.js demo        # expect 42 OK / 7 LEAK / 1 BLOCKED, exit 1
node dist/src/cli/index.js demo --fixed # expect 50 OK, exit 0
```
