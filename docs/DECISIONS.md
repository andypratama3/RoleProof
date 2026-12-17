# Decisions

## D1 — TypeScript 7 for typecheck, TypeScript 6 for ESLint (Phase 0)
`typescript-eslint@8.76.0` declares `typescript >=4.8.4 <6.1.0`; TypeScript 7.0.2 ships no classic compiler API.
- `typescript7` (npm alias of `typescript@7.0.2`) runs `npm run typecheck`.
- `typescript@6.0.3` exists only so the ESLint parser loads.
Revisit when typescript-eslint supports TS 7.

## D2 — `computeVerdict` takes a `VerdictContext`
design.md reads `observation.config.access.loginPaths`, but `Observation` has no `config`. Signature:
`computeVerdict(observation, route, expected, { loginPaths })`. Keeps the function pure.

## D3 — Rules 11/12 merged into one branch
Rule 12's `!canaryInDom && !canaryInNetwork` is already guaranteed by Rule 2, so the check is dropped
(it would be unreachable and block 100% branch coverage). Priority order is unchanged.

## D4 — Positive control rewrites only `OK` cells, drops unused `routes` param
Only `verdict=DENY, expected=deny, outcome=OK` cells on routes with no ALLOW become
`REVIEW` + `+BASELINE_UNPROVEN`. Makes the step idempotent.

## D5 — Marker/canary required only for non-public routes (Req 2.14)
design.md refines every route; requirement 2.14 limits it to protected routes.

## D6 — Literal password rejection
Actor schema is strict; `password` key fails with an explicit message, and
`usernameEnv`/`passwordEnv` must match `^[A-Z_][A-Z0-9_]*$` so a password cannot hide there.

## D7 — Preliminary labeling helpers
`labelOutcome()` appends ` (PRELIMINARY)`; `isProvenFinding()` returns false for LEAK/BLOCKED under a
preliminary policy (Req 5.29-5.30). Reports must use them.

## D8 — Playwright browsers not downloaded yet
`playwright@1.66.0` installed with `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`; Chromium install happens in Phase 1.

## D9 — Guard proxy per browser context (Phase 1)
Verified experimentally: Playwright `context.route()` is **not** called for redirect hops, even after
`route.fulfill()` with a 3xx. A local → external redirect therefore bypassed the route guard.
Fix: every context runs through an in-process HTTP proxy (`src/engine/proxy.ts`, `bypass: '<-loopback>'`)
that re-applies `NetworkGuard.decide()` to each hop and connects only to the verified loopback address.
Blocked requests get the socket destroyed (network error), never a fake status.
Side effect: the pinned address also closes the DNS-rebinding window (PRD 10.5) — `S03` proves it.

## D10 — Proxy-level blocks are non-critical
Browser-internal traffic (e.g. autofill) also hits the proxy. Counting it as critical made every login
page `GUARD_BLOCKED`. Route-level blocks keep their real criticality; a blocked document redirect
already surfaces as `TARGET_ERROR`.

## D11 — Source runs on Node's native type stripping
Imports use `.ts` extensions (`allowImportingTsExtensions` + `rewriteRelativeImportExtensions`), so
`node src/...ts` runs without a build step and `tsc` still emits `.js`. No `tsx` dependency.

## D12 — Demo uses fixed ports and ships its approvals
Policy hash includes the target origin, so the demo binds `127.0.0.1:4310` (vulnerable) and `:4311`
(fixed). `demo/fixtures/approval.{mode}.json` are the "already approved for this repo" records
(Req 10.12); `S10` fails if the demo policy drifts from them.

## D13 — Identity optional for `auth: none`
PRD example `tamu` has no identity. Schema requires identity only for `auth: form`.

## D14 — Risky GET paths are always NOT_TESTED (`RISKY_PATH`)
The per-path exception list from PRD §10 needs a config field; it lands with the config work in Phase 2.

## D15 — Missing expectation gives NOT_TESTED (`NO_EXPECTATION`)
Requirement 2.13. `RunCell.expected` is nullable for that case.

## D16 — "Canary in DOM" means the serialized document
`page.content()` contains the canary, including hidden elements and inline data. Marker and deny text
use *visible* text only.

## D17 — Popups
`window.open` is replaced with `() => null` via init script, and any extra page in the context is closed.

## D18 — `ROLEPROOF_BROWSER_CHANNEL` (development only)
Lets the engine use an installed Chrome (`chrome`) when the Playwright Chromium download is unavailable.
Default is the bundled Chromium.

## D19 — Session lost during a run invalidates every cell of that actor
Post-run identity check failure rewrites all tested cells to `SESSION_INVALID` (Req 4.6-4.7, S09).

## D20 — Security parts that need Phase 3 components
- S08: fix-prompt exclusion is asserted when `fix-prompt.md` exists (Phase 3). Phase 1 proves run.json
  stores no page text and `escapeHtml()` neutralises it.
- S11: the Host/Origin predicate (`src/server/security.ts`) is tested; the Hono server will call it.

## D21 — Discovery drafts are honest and never allow by default
`draftPolicy()` adds only `ready` routes; `NEEDS_FIXTURE` and `SKIPPED_RISKY` routes stay in the discovery
listing for a human. New routes expect `deny` for every actor and use the route name as `evidence.marker`
(no placeholder, no invented canary — Req 7.14). A wrong marker yields `NO_EVIDENCE`, never a false OK. The
draft stays preliminary until a human edits it and approves the policy hash. An existing entry with the
same path keeps its id, marker, canary and expectations; actors it lacks are added as `deny`; existing
entries discovery did not report are kept. New ids are slugs of the path, deduplicated with `-2`, `-3`.

## D22 — Discovery filtering rules
- Laravel: GET routes only. Dropped silently: `_ignition`, `_debugbar`, `telescope`, `horizon`,
  `livewire`/`livewire-*`, `storage`, `sanctum/csrf-cookie`. Risky paths are kept as `SKIPPED_RISKY` so
  they are listed. Kind is `public` without an `auth`/`auth:*`/`Authenticate` middleware, else `object`
  with a `{param}`, else `list`. Middleware is a hint only.
- Next.js: `(group)` adds no segment; `_private`, `@slot` (renders inside its parent URL) and
  `(.)`/`(..)`/`(...)` intercepting folders are skipped with their subtrees; `%5F` is a literal `_`.
  Symlinks are not followed. `app/` and `src/app/` are both scanned; the first page for a path wins.
  Without middleware data, Next.js and manual routes are `list` (or `object` when dynamic), never `public`.

## D23 — Compare groups
`changed` is a sixth group for transitions outside Req 12.3-12.5 (e.g. OK→REVIEW, or same outcome with a
different reason code), so nothing is mislabelled `unchanged`.

## D24 — run.json carries route metadata
Reports must read only run.json (PRD 8), but route names and paths lived only in the policy, so the old
report code ran with an empty route list. `RunFile.routes` (id, name, path, kind) is written at run start.
Runs written before this field existed no longer load; v1 is unreleased, so no migration is kept.

## D25 — Live UI keeps the grid server-side
The browser opens after the run has started, so the hub applies every cell event to a server-side copy
of the run. `GET /api/state` and the first SSE event (`state`) deliver the whole grid; later events are
`cell` and `run`. Without this, cells finished before the page connected were lost.

## D26 — Policy editor writes through the MCP draft path
UI and MCP share `savePolicyDraft()` (validate, atomic write, delete approval.json). The UI edits only
expectations and markers; canaries stay file-only because they must come from approved test fixtures
(PRD 11).
