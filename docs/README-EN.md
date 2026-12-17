# RoleProof

**Log in as everyone. Prove who can open what.**

RoleProof is a command-line tool that tests access control of a web app running **on your own machine**.
It logs in as each test account (actor), opens each page (route) in Chromium, and records for every
route × actor cell whether access was open or closed — with a screenshot, HTTP status, final URL and
a reason code. A Word report (Indonesian and English), an HTML report and a fix prompt for coding
agents are generated from the results.

> These results cover only the listed pages, accounts, data and time. They do not prove that the
> application is free of vulnerabilities.

## What it is not

- Not a full penetration test or a security certificate.
- Never runs against production or public staging: only `localhost`, `127.0.0.1`, `[::1]`,
  `*.localhost` and `*.test` that resolve to loopback. There is no flag to bypass this.
- No brute force, fuzzing, SQL injection or CAPTCHA bypass. It does not click buttons and does not
  test write, delete or pay actions.
- No cloud account, telemetry or upload.

## Requirements

- Node.js 22.18 or newer
- Playwright Chromium: `npx playwright install chromium`

Tested on: **macOS 26 (Apple Silicon), Node.js 26.15**. Other platforms are untested.

## Install (local build — the npm package is not published yet)

```bash
npm install
npm run build
npm pack                      # creates roleproof-0.1.0.tgz
npm install -g ./roleproof-0.1.0.tgz
npx playwright install chromium
```

## Quick start: the demo

```bash
roleproof demo            # KelasKu, intentionally vulnerable: 42 OK, 7 LEAK, 1 BLOCKED (exit 1)
roleproof demo --fixed    # patched version: 50 OK (exit 0)
roleproof demo --live     # same, with the live grid in your browser
roleproof report          # DOCX (ID + EN), HTML and fix-prompt.md for the latest run
```

KelasKu has 5 actors (`tamu`, `siswa_a`, `siswa_b`, `guru`, `admin`), 10 routes and 4 deliberate bugs:
a student reading another student's report card (B1), a salary page that says "access denied" while
its API sends the data to every logged-in user (B2), a hidden admin menu whose URL is open (B3), and
a teacher wrongly blocked from reports (B4). All data is fictional.

## Your own app

```bash
roleproof init            # roleproof.config.yaml, roleproof.policy.yaml, .env.roleproof (+ .gitignore)
# edit the files: actors, login selectors, routes, expectations, markers/canaries
roleproof doctor          # PASS / WARN / FAIL with fixes
roleproof approve         # human approval in an interactive terminal
roleproof run --live
roleproof report
```

- **Credentials** are read from environment variables named in the config (`usernameEnv`,
  `passwordEnv`), typically set in `.env.roleproof`. Literal passwords in the config are rejected.
- **Markers** are visible text proving a page loaded. **Canaries** are unique strings you seed into
  test data (e.g. `RP-CANARY-RAPOR-A`); a canary found in the page *or in any same-origin response*
  is the strongest evidence and catches data hidden by the UI.
- **Dashboards that poll or hold an SSE/WebSocket connection**: RoleProof does not wait for an idle
  network (such apps never go idle). It waits for the DOM, then for the marker or deny text to appear
  for up to `execution.markerTimeoutMs` (default 3000 ms). Raise it when your dashboard renders its
  data later than that. For a login that posts with `fetch` instead of a form submit, it also waits
  for the login request to finish before checking identity.
- **Approval**: the SHA-256 of the normalized policy (routes, expectations, evidence, actors, roles,
  target) is stored in `.roleproof/approval.json`. Any change makes results **PRELIMINARY** again.
  TTY approval is a procedural safeguard, not a security control: anyone with shell access can edit
  files.

### Discovery

```bash
roleproof discover                          # auto-detects the stack, then lists routes
roleproof discover --write                  # same, and merges into the policy (new routes = deny)
roleproof discover --stack nextjs           # App Router app/**/page.* + Pages Router pages/**
roleproof discover --stack node             # Express, Hono, Fastify, Koa Router, NestJS controllers
roleproof discover --stack openapi          # openapi/swagger .json/.yaml in the project
roleproof discover --stack laravel          # asks first: runs `php artisan route:list --json`
roleproof discover --stack manual --file routes.yaml
```

Every adapter reads the project's own files: `auto` checks `package.json`, `composer.json`, the
Next.js folders and any OpenAPI/Swagger document, and prints what it detected (`detectedBy` in
`--json`). The Node adapter parses source with the TypeScript parser and never executes it; it
follows `app.use('/admin', router)` into other files and resolves each router's own `basePath()`.
Nothing about the target is predefined: paths, route names and mount prefixes all come from the
project.

Dynamic routes (`[id]`, `{user}`) are listed as `NEEDS_FIXTURE`; risky paths (logout, delete, pay,
reset, …) are never visited automatically. To test such a GET route on purpose, list its exact path
under `access.allowRiskyPaths`.

### Re-test and compare

```bash
roleproof run --from <run-id> --only-failed   # re-run LEAK, BLOCKED and REVIEW cells only
roleproof compare <old-run-id> <new-run-id>   # fixed / regressed / unchanged / changed / new / removed
roleproof clean --keep 5                      # preview; add --yes to delete older runs
```

## Live grid, replay and policy editor

```bash
roleproof run --live          # live grid + policy editor (drafts only)
roleproof replay [run-id]     # replay a saved run.json; the REPLAY label is always visible
```

The UI server binds `127.0.0.1` on a random port. The terminal prints a one-time link (`?token=…`);
the token is moved into an HttpOnly SameSite=Strict cookie and removed from the address bar.
`--no-open` only prints the link. Add `?record=1` for the 9:16 recording layout (1080×1920).
Screens: grid (click a cell for details and the screenshot), Policy (edit allow/deny and markers;
saving always creates a draft and voids approval — there is no approve button) and Compare (fixed,
regressed, changed, new, removed). From a source checkout the UI needs `npm run build:ui`.

## Outcomes and exit codes

| Expected | Verdict | Outcome |
|---|---|---|
| allow | ALLOW | OK |
| deny | DENY | OK |
| deny | ALLOW | **LEAK** |
| allow | DENY | **BLOCKED** |
| any | INCONCLUSIVE / ERROR | REVIEW |
| not run | – | NOT_TESTED |

Exit: `0` all OK and approved · `1` LEAK/BLOCKED and approved · `2` REVIEW, NOT_TESTED, cancelled or
preliminary · `3` invalid config or security rule · `4` internal error. Priority: 4 > 3 > 1 > 2 > 0.
`--json` prints exactly one JSON document on stdout; logs go to stderr.

## AI agents (MCP)

`roleproof mcp` serves 7 tools over stdio: `roleproof_status`, `roleproof_discover`,
`roleproof_write_draft`, `roleproof_run`, `roleproof_get_run`, `roleproof_export_report`,
`roleproof_compare`. There is **no approve tool**. The agent skill lives in
`skills/roleproof/SKILL.md`.

- **Claude Code**: this repository is a plugin (`.claude-plugin/`, `.mcp.json` pointing at the local
  build `dist/src/cli/index.js`).
- **OpenCode / OMP**: `roleproof skill-install` copies the skill to `.agents/skills/roleproof/SKILL.md`
  (prints the destination first). MCP config formats differ per version — check
  `opencode --version` and that version's docs; the server command is `roleproof mcp`.
  For OMP, `.omp/mcp.json` is community guidance, not verified here.

## Files

`.roleproof/runs/<run-id>/run.json` (atomic write), `screenshots/*.png` (masked, SHA-256 recorded),
`report/` — files 0600, folders 0700. Nothing is uploaded. See `SECURITY.md` for the full list of
guards and known limits.
