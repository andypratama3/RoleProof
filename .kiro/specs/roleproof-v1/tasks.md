# Implementation Plan: RoleProof v1

## Overview

This implementation plan outlines the tasks required to build RoleProof v1, a CLI tool for testing access control in local web applications. The plan is organized into phases with clear gates and checkpoints.

The implementation follows a bottom-up approach: foundation → core engine → demo → CLI → reports → UI → integrations → packaging.

## Tasks

### Phase 0: Foundation and Core Types

- [x] 1. Setup project structure and tooling
  - [x] 1.1 Initialize Node.js project with TypeScript ESM strict mode
    _Requirements: All_
  - [x] 1.2 Configure tsconfig.json, package.json, ESLint, and Prettier
    _Requirements: All_
  - [x] 1.3 Setup Vitest for unit tests and Playwright for integration tests
    _Requirements: 11.1-11.10_
  - [x] 1.4 Create `.gitignore` including `.env.roleproof`, `.roleproof/`, `node_modules/`
    _Requirements: 2.11, 3.18_
  - [x] 1.5 Setup lockfile (npm, yarn, or pnpm)
    _Requirements: All_

- [x] 2. Define core type system and schemas
  - [x] 2.1 Create Zod schemas in `src/config/schema.ts`: Config, Policy, Route, Actor
    _Requirements: 2.1-2.17_
  - [x] 2.2 Create core types in `src/shared/types.ts`: RunFile, RunCell, Observation, Verdict, Outcome
    _Requirements: 4.21-4.23, 5.1-5.3_
  - [x] 2.3 Create error types in `src/shared/errors.ts`: ValidationError, SecurityError, ConfigError
    _Requirements: 11.7-11.9_
  - [x] 2.4 Implement loopback URL validation with DNS resolution
    _Requirements: 2.5-2.6, 3.1-3.3_
  - [x] 2.5 Implement actor schema validation rejecting literal passwords
    _Requirements: 2.9-2.10_

- [x] 3. Implement verdict engine (pure function)
  - [x] 3.1 Create `src/engine/verdict.ts` with `computeVerdict()` function
    _Requirements: 5.1-5.3_
  - [x] 3.2 Implement Rule 1: Session Invalid → INCONCLUSIVE/SESSION_INVALID
    _Requirements: 5.5_
  - [x] 3.3 Implement Rule 2: Canary Exposed → ALLOW/CANARY_EXPOSED (highest priority)
    _Requirements: 5.6-5.8_
  - [x] 3.4 Implement Rule 3: Target Error → ERROR/TARGET_ERROR
    _Requirements: 5.9_
  - [x] 3.5 Implement Rule 4: Body Incomplete → INCONCLUSIVE/BODY_INCOMPLETE
    _Requirements: 5.10_
  - [x] 3.6 Implement Rule 5: Guard Blocked → INCONCLUSIVE/GUARD_BLOCKED
    _Requirements: 5.11-5.12_
  - [x] 3.7 Implement Rule 6: HTTP Denied (401/403) → DENY/HTTP_DENIED
    _Requirements: 5.13_
  - [x] 3.8 Implement Rule 7: Login Redirect → DENY/LOGIN_REDIRECT
    _Requirements: 5.14_
  - [x] 3.9 Implement Rule 8: Marker Conflict → INCONCLUSIVE/MARKER_CONFLICT
    _Requirements: 5.15_
  - [x] 3.10 Implement Rule 9: Deny Text → DENY/DENY_TEXT
    _Requirements: 5.16_
  - [x] 3.11 Implement Rule 10: Not Found → INCONCLUSIVE/NOT_FOUND
    _Requirements: 5.17_
  - [x] 3.12 Implement Rule 11: Marker Visible (no canary) → ALLOW/MARKER_VISIBLE
    _Requirements: 5.18_
  - [x] 3.13 Implement Rule 12: Canary Missing → INCONCLUSIVE/CANARY_MISSING
    _Requirements: 5.19_
  - [x] 3.14 Implement Rule 13: No Evidence → INCONCLUSIVE/NO_EVIDENCE
    _Requirements: 5.20_
  - [x] 3.15 Implement outcome mapping: verdict + expectation → outcome
    _Requirements: 5.21-5.25_
  - [x] 3.16 Implement positive control check with `applyPositiveControl()`
    _Requirements: 5.26-5.28_
  - [x] 3.17 Implement preliminary status labeling
    _Requirements: 5.29-5.30_

- [x] 4. Write comprehensive verdict engine tests
  - [x] 4.1 Write unit tests for all 13 verdict rules (100% coverage required)
    _Requirements: 5.4-5.20_
  - [x] 4.2 Write unit tests for all outcome combinations
    _Requirements: 5.21-5.25_
  - [x] 4.3 Write unit tests for positive control check
    _Requirements: 5.26-5.28_
  - [x] 4.4 Write unit tests for preliminary labeling
    _Requirements: 5.29-5.30_
  - [x] 4.5 Verify determinism: same input always produces same output
    _Requirements: 5.3_

**Gate 0:** All tests pass, typecheck passes, lint passes, all verdict and outcome rules have test coverage

---

## Phase 1: Demo Application and Test Engine

- [x] 5. Build KelasKu demo application
  - [x] 5.1 Create demo app structure in `demo/kelaskusrc/`
    _Requirements: 10.1_
  - [x] 5.2 Implement 10 routes: home, profil, nilai, absensi, rapor, gaji, admin-users, admin-pengaturan, admin-laporan, pengumuman-draft
    _Requirements: 10.6_
  - [x] 5.3 Implement 5 actors: tamu, siswa_a, siswa_b, guru, admin with form login
    _Requirements: 10.7_
  - [x] 5.4 Create vulnerable mode with 4 intentional bugs (B1-B4)
    _Requirements: 10.3-10.4, 10.14-10.17_
  - [x] 5.5 Create fixed mode with all bugs patched
    _Requirements: 10.5_
  - [x] 5.6 Add footer text "DEMO: celah dibuat sengaja"
    _Requirements: 10.10_
  - [x] 5.7 Use fictional data only (no real school names or logos)
    _Requirements: 10.11_
  - [x] 5.8 Create approved policy YAML for demo
    _Requirements: 10.12_
  - [x] 5.9 Seed canary text in demo data fixtures
    _Requirements: 7.14-7.15_

- [x] 6. Implement browser session management
  - [x] 6.1 Create `src/engine/session.ts` with `login()` function
    _Requirements: 4.3-4.4_
  - [x] 6.2 Implement form filling using configured selectors
    _Requirements: 4.4_
  - [x] 6.3 Create `verifyIdentity()` function checking identity text at identity.path
    _Requirements: 4.5-4.7_
  - [x] 6.4 Implement pre-test identity verification
    _Requirements: 4.5_
  - [x] 6.5 Implement post-test identity verification
    _Requirements: 4.6_
  - [x] 6.6 Handle session invalid: set verdict INCONCLUSIVE/SESSION_INVALID
    _Requirements: 4.7_

- [x] 7. Implement network guard
  - [x] 7.1 Create `src/engine/guard.ts` with `setupGuard()` function
    _Requirements: 3.9-3.17_
  - [x] 7.2 Block non-loopback hosts with DNS resolution check
    _Requirements: 3.2, 3.17_
  - [x] 7.3 Block redirects to external hosts
    _Requirements: 3.3_
  - [x] 7.4 Block URLs with username/password
    _Requirements: 3.4_
  - [x] 7.5 Block non-http/https schemes
    _Requirements: 3.5_
  - [x] 7.6 Allow only GET/HEAD/OPTIONS after login
    _Requirements: 3.9_
  - [x] 7.7 Block POST/PUT/DELETE/PATCH after login (except whitelisted readOnlyPosts)
    _Requirements: 3.10-3.11_
  - [x] 7.8 Block WebSocket connections
    _Requirements: 3.12_
  - [x] 7.9 Block service worker registration
    _Requirements: 3.13_
  - [x] 7.10 Block popup windows and downloads
    _Requirements: 3.14_
  - [x] 7.11 Allow GET to assetHosts for CSS/font/image only, strip auth headers
    _Requirements: 3.15-3.16_
  - [x] 7.12 Mark request as critical if resourceType is document/script/fetch/xhr
    _Requirements: 5.12_

- [x] 8. Implement observation collection
  - [x] 8.1 Create `src/engine/observer.ts` with `collectObservation()` function
    _Requirements: 4.13_
  - [x] 8.2 Collect status, URL akhir, redirect chain
    _Requirements: 4.13_
  - [x] 8.3 Check marker visibility in DOM
    _Requirements: 4.14_
  - [x] 8.4 Check deny text visibility in DOM
    _Requirements: 4.13_
  - [x] 8.5 Search canary in DOM with text search
    _Requirements: 4.14_
  - [x] 8.6 Implement `scanNetworkForCanary()` checking same-origin responses (document/JSON/HTML/text)
    _Requirements: 4.15_
  - [x] 8.7 Limit body inspection to 2MB per response
    _Requirements: 4.16_
  - [x] 8.8 Mark bodyInspection as incomplete if size exceeded or read failed
    _Requirements: 4.17_
  - [x] 8.9 Collect blocked requests count and types
    _Requirements: 4.13_
  - [x] 8.10 Collect error message and duration
    _Requirements: 4.13_

- [x] 9. Implement screenshot capture with masking
  - [x] 9.1 Create `src/engine/screenshot.ts` with `captureScreenshot()` function
    _Requirements: 4.18_
  - [x] 9.2 Apply mask to selectors from config before capture
    _Requirements: 4.18, 3.22_
  - [x] 9.3 If mask fails, skip screenshot and log reason
    _Requirements: 3.22_
  - [x] 9.4 Save screenshot with actor_route naming pattern
    _Requirements: 4.19_
  - [x] 9.5 Compute and store SHA-256 hash
    _Requirements: 4.20_

- [x] 10. Implement test runner orchestration
  - [x] 10.1 Create `src/engine/runner.ts` with `TestRunner` class
    _Requirements: 4.1-4.27_
  - [x] 10.2 Launch Chromium browser with headless mode
    _Requirements: 4.1_
  - [x] 10.3 Create isolated context per actor
    _Requirements: 4.1-4.2_
  - [x] 10.4 Apply guard to each context
    _Requirements: 4.1_
  - [x] 10.5 Run actors in parallel up to execution.concurrency
    _Requirements: 4.8_
  - [x] 10.6 Run routes sequentially per actor
    _Requirements: 4.9_
  - [x] 10.7 Apply settleMs delay between requests
    _Requirements: 4.10_
  - [x] 10.8 Navigate with navigationTimeoutMs, wait for networkidle
    _Requirements: 4.11-4.12_
  - [x] 10.9 For each cell: collect observation → compute verdict → capture screenshot
    _Requirements: 4.21-4.22_
  - [x] 10.10 Apply positive control after all cells complete
    _Requirements: 5.26-5.28_
  - [x] 10.11 Handle Ctrl+C cancellation: close contexts, set state cancelled
    _Requirements: 4.24-4.25_
  - [x] 10.12 Collect Git commit hash and dirty status
    _Requirements: 4.26_
  - [x] 10.13 Write run.json atomically with temp file + rename
    _Requirements: 4.27_

- [x] 11. Implement policy approval mechanism
  - [x] 11.1 Create `src/config/approval.ts` with `computePolicyHash()` function
    _Requirements: 2.15-2.16_
  - [x] 11.2 Normalize policy: sort routes, actors, expectations for deterministic hash
    _Requirements: 2.16_
  - [x] 11.3 Include target origin in hash
    _Requirements: 2.16_
  - [x] 11.4 Create `approvePolicy()` with TTY check
    _Requirements: 1.7_
  - [x] 11.5 Reject approval if not TTY
    _Requirements: 1.7_
  - [x] 11.6 Show summary: routes, actors, cells, expectations count
    _Requirements: 1.6_
  - [x] 11.7 Ask interactive confirmation "Approve this policy? (yes/no)"
    _Requirements: 1.6_
  - [x] 11.8 Save approval record to `.roleproof/approval.json` with permission 0600
    _Requirements: 2.18_
  - [x] 11.9 Create `.roleproof/` directory with permission 0700
    _Requirements: 3.23_
  - [x] 11.10 Implement `loadApproval()` and `isPolicyApproved()` functions
    _Requirements: 2.17_

- [x] 12. Write golden tests for demo application
  - [x] 12.1 Create `tests/golden/vulnerable.test.ts`
    _Requirements: 10.8_
  - [x] 12.2 Test vulnerable mode produces exact: 42 OK, 7 LEAK, 1 BLOCKED, 0 REVIEW
    _Requirements: 10.8_
  - [x] 12.3 Verify specific bugs: B1 (siswa_b → rapor siswa_a), B2 (gaji API leak), B3 (admin-users UI leak), B4 (guru blocked from laporan)
    _Requirements: 10.14-10.17_
  - [x] 12.4 Verify reasonCode for each specific bug cell
    _Requirements: 10.13_
  - [x] 12.5 Create `tests/golden/fixed.test.ts`
    _Requirements: 10.9_
  - [x] 12.6 Test fixed mode produces exact: 50 OK, 0 LEAK, 0 BLOCKED, 0 REVIEW
    _Requirements: 10.9_

- [x] 13. Write security tests (S01-S12)
  - [x] 13.1 S01: Reject `https://example.com` target
    _Requirements: 3.1_
  - [x] 13.2 S02: Block redirect to external host
    _Requirements: 3.3_
  - [x] 13.3 S03: Reject hostname that resolves to non-loopback
    _Requirements: 3.2_
  - [x] 13.4 S04: Verify demo server receives 0 POST after login
    _Requirements: 3.9_
  - [x] 13.5 S05: Block service worker registration
    _Requirements: 3.13_
  - [x] 13.6 S06: Password sentinel never appears in output/logs/reports
    _Requirements: 3.19-3.21_
  - [x] 13.7 S07: Reject path traversal in evidence file access
    _Requirements: 3.30_
  - [x] 13.8 S08: Escape HTML from target in reports (no XSS)
    _Requirements: 3.24_
  - [x] 13.9 S09: Session expires mid-run → REVIEW not OK
    _Requirements: 4.7_
  - [x] 13.10 S10: Policy change after approval → status becomes preliminary
    _Requirements: 2.17, 5.29_
  - [x] 13.11 S11: UI server rejects foreign origin API calls
    _Requirements: 3.28_
  - [x] 13.12 S12: Risky GET path `/logout` not tested automatically
    _Requirements: 3.18_

**Gate 1:** Golden tests pass with exact counts, all security tests pass, demo runs successfully in both modes

---

## Phase 2: CLI and Configuration

- [ ] 14. Implement CLI framework
  - [ ] 14.1 Create `src/cli/index.ts` with commander setup
    _Requirements: 1.1-1.16_
  - [ ] 14.2 Implement `roleproof demo` command
    _Requirements: 1.1-1.2_
  - [ ] 14.3 Implement `roleproof run` command with `--live`, `--from`, `--only-failed` flags
    _Requirements: 1.3-1.4_
  - [ ] 14.4 Implement `roleproof report` command
    _Requirements: 1.5_
  - [ ] 14.5 Implement `roleproof approve` command
    _Requirements: 1.6-1.7_
  - [ ] 14.6 Implement `roleproof doctor` command
    _Requirements: 1.8_
  - [ ] 14.7 Implement `roleproof init` command with `--force` flag
    _Requirements: 1.9-1.10_
  - [ ] 14.8 Implement `roleproof discover` command with `--stack` option
    _Requirements: 1.11_
  - [ ] 14.9 Implement `roleproof compare` command
    _Requirements: 1.12_
  - [ ] 14.10 Implement `roleproof clean` command with preview
    _Requirements: 1.13-1.14_
  - [ ] 14.11 Implement `roleproof mcp` command
    _Requirements: 1.15_
  - [ ] 14.12 Support `--json` flag for applicable commands
    _Requirements: 1.16_

- [ ] 15. Implement exit code strategy
  - [ ] 15.1 Create `src/cli/exit-codes.ts` with ExitCode enum
    _Requirements: 11.1-11.6_
  - [ ] 15.2 Implement `setExitCode()` with priority: 4 > 3 > 1 > 2 > 0
    _Requirements: 11.6_
  - [ ] 15.3 Implement `handleError()` mapping errors to exit codes
    _Requirements: 11.7-11.10_
  - [ ] 15.4 Return 0 for all OK + approved
    _Requirements: 11.1_
  - [ ] 15.5 Return 1 for LEAK/BLOCKED + approved
    _Requirements: 11.2_
  - [ ] 15.6 Return 2 for REVIEW/NOT_TESTED/cancelled/preliminary
    _Requirements: 11.3_
  - [ ] 15.7 Return 3 for config invalid or security blocked
    _Requirements: 11.4_
  - [ ] 15.8 Return 4 for internal errors
    _Requirements: 11.5_

- [ ] 16. Implement config loader and validator
  - [ ] 16.1 Create `src/config/loader.ts` with `loadConfig()` function
    _Requirements: 2.1_
  - [ ] 16.2 Read `roleproof.config.yaml` and validate with Zod
    _Requirements: 2.1, 2.3_
  - [ ] 16.3 Read `roleproof.policy.yaml` and validate with Zod
    _Requirements: 2.2, 2.3_
  - [ ] 16.4 Reject unknown fields with location in error message
    _Requirements: 2.4_
  - [ ] 16.5 Read `.env.roleproof` if present
    _Requirements: 2.11_
  - [ ] 16.6 Resolve environment variables for actor credentials
    _Requirements: 2.9_
  - [ ] 16.7 Reject config with literal passwords
    _Requirements: 2.10_
  - [ ] 16.8 Validate every route has expectation for every actor
    _Requirements: 2.12-2.13_
  - [ ] 16.9 Validate protected routes have marker or canary
    _Requirements: 2.14_

- [ ] 17. Implement `roleproof doctor` checks
  - [ ] 17.1 Check Node.js version >= 22.18
    _Requirements: 1.8_
  - [ ] 17.2 Check Playwright Chromium installation
    _Requirements: 1.8_
  - [ ] 17.3 Check target URL is reachable
    _Requirements: 1.8_
  - [ ] 17.4 Check login selectors exist on login page
    _Requirements: 1.8_
  - [ ] 17.5 Check database URL in target `.env` - warn if non-loopback
    _Requirements: 3.6_
  - [ ] 17.6 Return PASS/WARN/FAIL per check with actionable messages
    _Requirements: 1.8_

- [ ] 18. Implement `roleproof init` scaffolding
  - [ ] 18.1 Create template `roleproof.config.yaml`
    _Requirements: 1.9_
  - [ ] 18.2 Create template `roleproof.policy.yaml`
    _Requirements: 1.9_
  - [ ] 18.3 Create template `.env.roleproof` with example credentials
    _Requirements: 1.9_
  - [ ] 18.4 Add `.env.roleproof` and `.roleproof/` to `.gitignore`
    _Requirements: 2.11_
  - [ ] 18.5 Reject overwrite unless `--force` given
    _Requirements: 1.10_

---

## Phase 3: Reports and UI

- [ ] 19. Implement DOCX report generator (Indonesian)
  - [ ] 19.1 Create `src/report/docx-id.ts` with `generateDOCXIndonesian()`
    _Requirements: 6.1_
  - [ ] 19.2 Build cover page with product, target, timestamp, run ID, commit, policy status
    _Requirements: 6.4_
  - [ ] 19.3 Add [PRELIMINARY] label if policy status preliminary
    _Requirements: 6.5_
  - [ ] 19.4 Add Indonesian disclaimer text
    _Requirements: 6.6_
  - [ ] 19.5 Build summary section with computed counts from cells array
    _Requirements: 6.7-6.8_
  - [ ] 19.6 Build environment section with actors list
    _Requirements: 6.9_
  - [ ] 19.7 Build access matrix table (rows=routes, cols=actors)
    _Requirements: 6.10_
  - [ ] 19.8 Build black box testing table with all 7 columns
    _Requirements: 6.11-6.12_
  - [ ] 19.9 Map outcome to Indonesian conclusion text
    _Requirements: 6.13_
  - [ ] 19.10 Build findings detail section for LEAK/BLOCKED/REVIEW with screenshots
    _Requirements: 6.14_
  - [ ] 19.11 Build NOT_TESTED list with reasons
    _Requirements: 6.15_
  - [ ] 19.12 Build appendix with evidence hashes and tool version
    _Requirements: 6.16_
  - [ ] 19.13 Use A4 format, landscape for wide tables, repeat headers, prevent row breaks
    _Requirements: 6.17-6.20_
  - [ ] 19.14 Use built-in Word heading styles
    _Requirements: 6.21_
  - [ ] 19.15 Make tables and captions editable
    _Requirements: 6.22_
  - [ ] 19.16 Add alt text to images
    _Requirements: 6.23_
  - [ ] 19.17 Use Times New Roman 12pt body, 9pt table minimum
    _Requirements: 6.24_

- [ ] 20. Implement DOCX report generator (English)
  - [ ] 20.1 Create `src/report/docx-en.ts` with `generateDOCXEnglish()`
    _Requirements: 6.2_
  - [ ] 20.2 Use same structure as Indonesian but with English text
    _Requirements: 6.2_
  - [ ] 20.3 Add English disclaimer text
    _Requirements: 6.6_
  - [ ] 20.4 Map outcome to English conclusion text
    _Requirements: 6.13_
  - [ ] 20.5 Use Arial 11pt font
    _Requirements: 6.25_

- [ ] 21. Implement HTML report generator
  - [ ] 21.1 Create `src/report/html.ts` with `generateHTML()`
    _Requirements: 6.3_
  - [ ] 21.2 Generate standalone HTML with embedded CSS
    _Requirements: 6.3_
  - [ ] 21.3 Escape all text from target application
    _Requirements: 3.24_
  - [ ] 21.4 Use same structure as DOCX: cover, summary, matrix, table, findings
    _Requirements: 6.3_

- [ ] 22. Implement fix prompt generator
  - [ ] 22.1 Create `src/report/fix-prompt.ts` with `generateFixPrompt()`
    _Requirements: 6.27_
  - [ ] 22.2 List all LEAK and BLOCKED findings with route, actor, expected, verdict, channel, reason
    _Requirements: 6.27_
  - [ ] 22.3 Instruct coding agent to: find server access control, fix root cause, check object ownership, add automated tests, don't just hide UI, re-run RoleProof
    _Requirements: 6.28-6.30_
  - [ ] 22.4 Only include route ID, path, status, reasonCode - no page content
    _Requirements: 3.21_

- [ ] 23. Test report generation
  - [ ] 23.1 Generate DOCX ID from vulnerable demo run.json
    _Requirements: 6.1_
  - [ ] 23.2 Open DOCX manually and verify: cover, summary counts, matrix, table rows, findings with screenshots, NOT_TESTED list, appendix
    _Requirements: 6.4-6.16_
  - [ ] 23.3 If LibreOffice available, render DOCX to PDF and visually check each page
    _Requirements: 6.26_
  - [ ] 23.4 Generate DOCX EN and verify English text
    _Requirements: 6.2_
  - [ ] 23.5 Generate HTML and open in browser
    _Requirements: 6.3_
  - [ ] 23.6 Generate fix-prompt.md and verify content
    _Requirements: 6.27-6.30_

- [ ] 24. Implement local server for Live Grid UI
  - [ ] 24.1 Create `src/server/index.ts` with Hono app
    _Requirements: 8.1_
  - [ ] 24.2 Bind server to `127.0.0.1` only with random port
    _Requirements: 3.25_
  - [ ] 24.3 Generate random session token
    _Requirements: 3.26_
  - [ ] 24.4 Move token from URL to HttpOnly SameSite=Strict cookie
    _Requirements: 3.27_
  - [ ] 24.5 Validate Host and Origin headers
    _Requirements: 3.28_
  - [ ] 24.6 Apply Content-Security-Policy without external scripts
    _Requirements: 3.29_
  - [ ] 24.7 Serve static UI files
    _Requirements: 8.1_
  - [ ] 24.8 Implement GET `/api/run/:id` endpoint
    _Requirements: 8.1_
  - [ ] 24.9 Implement GET `/api/evidence/:path` with path traversal prevention
    _Requirements: 3.30_
  - [ ] 24.10 Implement Server-Sent Events endpoint `/api/stream/:id`
    _Requirements: 8.3_

- [ ] 25. Build Live Grid UI (React + Vite)
  - [ ] 25.1 Setup React 19 + Vite 8 + Tailwind CSS 4 in `ui/`
    _Requirements: 8.1_
  - [ ] 25.2 Create `LiveGrid` component: rows=routes, cols=actors
    _Requirements: 8.2_
  - [ ] 25.3 Connect to SSE endpoint and update cells on events
    _Requirements: 8.3_
  - [ ] 25.4 Display cell status with color + icon: OK(green), LEAK(red), BLOCKED(orange), REVIEW(gray)
    _Requirements: 8.4, 8.10_
  - [ ] 25.5 Use color palette from design: latar=#071B33, panel=#0D2747, text=#F4F8FC
    _Requirements: 8.10_
  - [ ] 25.6 Create `CellDetail` modal showing: expectation, verdict, outcome, reason, status, URL, channel, screenshot
    _Requirements: 8.5_
  - [ ] 25.7 Display progress: "X / Y cells completed"
    _Requirements: 8.6_
  - [ ] 25.8 Display elapsed time
    _Requirements: 8.7_
  - [ ] 25.9 Display product name from config
    _Requirements: 8.8_
  - [ ] 25.10 Show PRELIMINARY label if policy status preliminary
    _Requirements: 8.9_
  - [ ] 25.11 Ensure accessibility: status uses icon + text, keyboard nav, respects prefers-reduced-motion
    _Requirements: 8.11-8.13_
  - [ ] 25.12 Test on viewports: 1440x900, 1024x768, 390x844
    _Requirements: 8.14_

- [ ] 26. Implement recording mode layout
  - [ ] 26.1 Detect `?record=1` query parameter
    _Requirements: 8.15_
  - [ ] 26.2 Render canvas 1080x1920 that fits viewport
    _Requirements: 8.15_
  - [ ] 26.3 Show max 6 routes and 5 actors per screen
    _Requirements: 8.16_
  - [ ] 26.4 Use text size equivalent to 32px on 1080px canvas
    _Requirements: 8.17_
  - [ ] 26.5 On first LEAK: focus cell, show "Expected: DENY", "Actual: OPEN"
    _Requirements: 8.18_
  - [ ] 26.6 Apply safe areas: 220px top, 360px bottom, 160px right for TikTok UI
    _Requirements: 8.19_
  - [ ] 26.7 Limit animation to 300ms max
    _Requirements: 8.20_
  - [ ] 26.8 Show DEMO or REPLAY label always visible if applicable
    _Requirements: 8.21_

---

## Phase 4: Discovery and Comparison

- [ ] 27. Implement Laravel discovery adapter
  - [ ] 27.1 Create `src/discovery/laravel.ts` with `discoverLaravel()`
    _Requirements: 7.1_
  - [ ] 27.2 Execute `php artisan route:list --json` from project root
    _Requirements: 7.1_
  - [ ] 27.3 Ask user confirmation before execution (bootstrap warning)
    _Requirements: 7.2_
  - [ ] 27.4 Parse JSON output to extract GET routes with names and middleware
    _Requirements: 7.3_
  - [ ] 27.5 Ignore debug, asset, and risky action routes
    _Requirements: 7.4_
  - [ ] 27.6 Set source to `laravel` for discovered routes
    _Requirements: 7.12_

- [ ] 28. Implement Next.js App Router discovery adapter
  - [ ] 28.1 Create `src/discovery/nextjs.ts` with `discoverNextJS()`
    _Requirements: 7.5_
  - [ ] 28.2 Scan `app/**/page.*` and `src/app/**/page.*` files
    _Requirements: 7.6_
  - [ ] 28.3 Ignore route groups `(group)`, private folders `_folder`, parallel routes `@folder`, intercepting routes `(..)folder`
    _Requirements: 7.7_
  - [ ] 28.4 Detect dynamic segments `[id]` and mark as NEEDS_FIXTURE
    _Requirements: 7.8_
  - [ ] 28.5 Set source to `nextjs` for discovered routes
    _Requirements: 7.12_

- [ ] 29. Implement policy editor UI component
  - [ ] 29.1 Create `PolicyEditor` component
    _Requirements: 7.10_
  - [ ] 29.2 Load routes and actors from policy
    _Requirements: 7.10_
  - [ ] 29.3 Allow editing expectation (allow/deny) per route-actor combination
    _Requirements: 7.10_
  - [ ] 29.4 Save changes to draft policy YAML
    _Requirements: 7.10_
  - [ ] 29.5 Disable approval from UI (approval requires TTY)
    _Requirements: 9.11_
  - [ ] 29.6 Show source (manual/laravel/nextjs/inferred) and reasoning if from AI
    _Requirements: 7.11-7.12_

- [ ] 31. Implement run comparison
  - [ ] 31.1 Create `src/cli/commands/compare.ts`
    _Requirements: 12.1_
  - [ ] 31.2 Load two run.json files by run ID
    _Requirements: 12.1_
  - [ ] 31.3 Group cells into: fixed, regressed, unchanged, new, removed
    _Requirements: 12.2-12.7_
  - [ ] 31.4 Fixed: was LEAK/BLOCKED, now OK
    _Requirements: 12.3_
  - [ ] 31.5 Regressed: was OK, now LEAK/BLOCKED
    _Requirements: 12.4_
  - [ ] 31.6 Unchanged: same outcome
    _Requirements: 12.5_
  - [ ] 31.7 New: route/actor only in new run
    _Requirements: 12.6_
  - [ ] 31.8 Removed: route/actor only in old run
    _Requirements: 12.7_
  - [ ] 31.9 Display counts per group
    _Requirements: 12.8_
  - [ ] 31.10 Display detail for fixed and regressed cells
    _Requirements: 12.9_

- [ ] 32. Implement `--only-failed` retry mode
  - [ ] 32.1 Accept `--from <run-id>` and `--only-failed` flags on `roleproof run`
    _Requirements: 12.10_
  - [ ] 32.2 Load previous run.json
    _Requirements: 12.10_
  - [ ] 32.3 Filter cells to only LEAK, BLOCKED, or REVIEW outcomes
    _Requirements: 12.10_
  - [ ] 32.4 Execute test for filtered cells only
    _Requirements: 12.10_
  - [ ] 32.5 Save complete run.json including skipped cells
    _Requirements: 12.11_

---

## Phase 5: MCP Integration

- [ ] 33. Implement MCP server
  - [ ] 33.1 Create `src/mcp/server.ts` with stdio MCP server setup
    _Requirements: 9.1_
  - [ ] 33.2 Accept project root parameter at server start
    _Requirements: 9.12_
  - [ ] 33.3 Ensure stdout is protocol-only, logs go to stderr
    _Requirements: 9.14_

- [ ] 34. Implement MCP tools
  - [ ] 34.1 Implement `roleproof_status` tool: read config, policy, latest run
    _Requirements: 9.2_
  - [ ] 34.2 Implement `roleproof_discover` tool: call discovery adapter, return candidate routes
    _Requirements: 9.3_
  - [ ] 34.3 Implement `roleproof_write_draft` tool: save policy YAML, invalidate approval
    _Requirements: 9.4-9.5_
  - [ ] 34.4 Implement `roleproof_run` tool: start test run, return run ID immediately
    _Requirements: 9.6-9.7_
  - [ ] 34.5 Implement `roleproof_get_run` tool: read run.json and return progress or results
    _Requirements: 9.8_
  - [ ] 34.6 Implement `roleproof_export_report` tool: generate DOCX/HTML/fix-prompt
    _Requirements: 9.9_
  - [ ] 34.7 Implement `roleproof_compare` tool: compare two runs
    _Requirements: 9.10_
  - [ ] 34.8 All tools respect security guards (loopback, no approval bypass, etc)
    _Requirements: 9.13_
  - [ ] 34.9 Document that approval requires TTY, cannot be done via MCP
    _Requirements: 9.11_

- [ ] 35. Create skill definition for AI agents
  - [ ] 35.1 Create `skills/roleproof/SKILL.md`
    _Requirements: 9.1_
  - [ ] 35.2 Document MCP tools usage
    _Requirements: 9.1_
  - [ ] 35.3 Provide workflow: check status → discover/draft → human approves via TTY → run → get results → explain findings → fix code → re-test
    _Requirements: 9.1_
  - [ ] 35.4 Clarify approval must happen via TTY, not MCP
    _Requirements: 9.11_

- [ ] 36. Create plugin manifests
  - [ ] 36.1 Create `.claude-plugin/marketplace.json` for Claude Code
    _Requirements: 9.1_
  - [ ] 36.2 Create `.mcp.json` for Claude Code MCP config
    _Requirements: 9.1_
  - [ ] 36.3 Document OpenCode integration with version-specific config format
    _Requirements: 9.1_
  - [ ] 36.4 Document OMP integration (community guidance)
    _Requirements: 9.1_
  - [ ] 36.5 Validate plugin with `claude plugin validate . --strict` if Claude Code available
    _Requirements: 9.1_

---

## Phase 6: Packaging and Release

- [ ] 37. Write documentation
  - [ ] 37.1 Create `README-ID.md` in Indonesian
    _Requirements: All_
  - [ ] 37.2 Create `README-EN.md` in English
    _Requirements: All_
  - [ ] 37.3 Document installation, quick start, demo, config, workflow
    _Requirements: All_
  - [ ] 37.4 Document only tested platforms and stacks
    _Requirements: 9.1_
  - [ ] 37.5 Create `SECURITY.md` with loopback enforcement, approval requirement, limitations
    _Requirements: 3.1-3.30_
  - [ ] 37.6 Create `CONTRIBUTING.md`
    _Requirements: All_
  - [ ] 37.7 Create `CHANGELOG.md`
    _Requirements: All_
  - [ ] 37.8 Add MIT LICENSE
    _Requirements: All_

- [ ] 38. Prepare for npm distribution
  - [ ] 38.1 Configure `package.json` with bin, files, scripts
    _Requirements: All_
  - [ ] 38.2 Build with `tsc` and Vite
    _Requirements: All_
  - [ ] 38.3 Run `npm pack --dry-run` and inspect content
    _Requirements: All_
  - [ ] 38.4 Audit tarball: no `.env`, `run.json`, cookies, personal paths
    _Requirements: 3.19-3.21_
  - [ ] 38.5 Create clean test directory, install from tarball, run demo
    _Requirements: 10.1_
  - [ ] 38.6 Verify demo works from clean install
    _Requirements: 10.1_

- [ ] 39. Final verification checklist
  - [ ] 39.1 All P0 and P1 requirements have passing tests
    _Requirements: All_
  - [ ] 39.2 Golden tests pass with exact cell counts and reasonCodes
    _Requirements: 10.8-10.9, 10.13_
  - [ ] 39.3 All security tests S01-S12 pass
    _Requirements: 3.1-3.30_
  - [ ] 39.4 No secrets in output, logs, screenshots, tarball
    _Requirements: 3.19-3.21_
  - [ ] 39.5 DOCX ID and EN rendered and manually checked page by page
    _Requirements: 6.1-6.26_
  - [ ] 39.6 UI tested with keyboard and three viewports
    _Requirements: 8.12-8.14_
  - [ ] 39.7 Tarball installs and demo runs from clean folder
    _Requirements: 10.1_
  - [ ] 39.8 README only mentions tested platforms
    _Requirements: 9.1_
  - [ ] 39.9 Reviewer documents remaining risks without hiding them
    _Requirements: All_
  - [ ] 39.10 No publication without explicit approval from Andy
    _Requirements: All_

---

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4", "1.5"] },
    { "id": 1, "tasks": ["2.1", "2.2", "2.3", "2.4", "2.5"] },
    { "id": 2, "tasks": ["3.1", "3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8", "3.9", "3.10", "3.11", "3.12", "3.13", "3.14", "3.15", "3.16", "3.17"] },
    { "id": 3, "tasks": ["4.1", "4.2", "4.3", "4.4", "4.5"] },
    { "id": 4, "tasks": ["5.1", "5.2", "5.3", "5.4", "5.5", "5.6", "5.7", "5.8", "5.9", "6.1", "6.2", "6.3", "6.4", "6.5", "6.6", "7.1", "7.2", "7.3", "7.4", "7.5", "7.6", "7.7", "7.8", "7.9", "7.10", "7.11", "7.12", "8.1", "8.2", "8.3", "8.4", "8.5", "8.6", "8.7", "8.8", "8.9", "8.10", "9.1", "9.2", "9.3", "9.4", "9.5", "10.1", "10.2", "10.3", "10.4", "10.5", "10.6", "10.7", "10.8", "10.9", "10.10", "10.11", "10.12", "10.13", "11.1", "11.2", "11.3", "11.4", "11.5", "11.6", "11.7", "11.8", "11.9", "11.10"] },
    { "id": 5, "tasks": ["12.1", "12.2", "12.3", "12.4", "12.5", "12.6", "13.1", "13.2", "13.3", "13.4", "13.5", "13.6", "13.7", "13.8", "13.9", "13.10", "13.11", "13.12"] },
    { "id": 6, "tasks": ["14.1", "14.2", "14.3", "14.4", "14.5", "14.6", "14.7", "14.8", "14.9", "14.10", "14.11", "14.12", "15.1", "15.2", "15.3", "15.4", "15.5", "15.6", "15.7", "15.8", "16.1", "16.2", "16.3", "16.4", "16.5", "16.6", "16.7", "16.8", "16.9", "17.1", "17.2", "17.3", "17.4", "17.5", "17.6", "18.1", "18.2", "18.3", "18.4", "18.5"] },
    { "id": 7, "tasks": ["19.1", "19.2", "19.3", "19.4", "19.5", "19.6", "19.7", "19.8", "19.9", "19.10", "19.11", "19.12", "19.13", "19.14", "19.15", "19.16", "19.17", "20.1", "20.2", "20.3", "20.4", "20.5", "21.1", "21.2", "21.3", "21.4", "22.1", "22.2", "22.3", "22.4"] },
    { "id": 8, "tasks": ["23.1", "23.2", "23.3", "23.4", "23.5", "23.6"] },
    { "id": 9, "tasks": ["24.1", "24.2", "24.3", "24.4", "24.5", "24.6", "24.7", "24.8", "24.9", "24.10", "25.1", "25.2", "25.3", "25.4", "25.5", "25.6", "25.7", "25.8", "25.9", "25.10", "25.11", "25.12", "26.1", "26.2", "26.3", "26.4", "26.5", "26.6", "26.7", "26.8"] },
    { "id": 10, "tasks": ["27.1", "27.2", "27.3", "27.4", "27.5", "27.6", "28.1", "28.2", "28.3", "28.4", "28.5", "29.1", "29.2", "29.3", "29.4", "29.5", "29.6", "31.1", "31.2", "31.3", "31.4", "31.5", "31.6", "31.7", "31.8", "31.9", "31.10", "32.1", "32.2", "32.3", "32.4", "32.5"] },
    { "id": 11, "tasks": ["33.1", "33.2", "33.3", "34.1", "34.2", "34.3", "34.4", "34.5", "34.6", "34.7", "34.8", "34.9", "35.1", "35.2", "35.3", "35.4", "36.1", "36.2", "36.3", "36.4", "36.5"] },
    { "id": 12, "tasks": ["37.1", "37.2", "37.3", "37.4", "37.5", "37.6", "37.7", "37.8", "38.1", "38.2", "38.3", "38.4", "38.5", "38.6", "39.1", "39.2", "39.3", "39.4", "39.5", "39.6", "39.7", "39.8", "39.9", "39.10"] }
  ]
}
```

**Checkpoints:**
- **Gate 0** (after wave 1): Foundation solid, verdict engine complete and tested
- **Gate Video** (after wave 3): Demo works, golden tests pass, can record demo video
- **Gate 1** (after wave 6): UI complete, reports tested, ready for real applications
- **Gate 2** (after wave 9): All requirements met, ready for local release

---

**Note:** Tasks marked with `*` are optional for v1. Focus on P0 and P1 requirements first.


## Notes

**Out of Scope for v1:** AI policy inference (task 30 from original plan) is deferred to v2. Policy must be manually written or discovered from framework routing.

**Optional Tasks:** Tasks marked with `*` are optional for v1. Focus on P0 and P1 requirements first.

**Testing Strategy:** Every phase must pass its gate before proceeding. Gate 0 and Gate Video are critical milestones - do not skip them.

**Security First:** All security tests (S01-S12) must pass before moving to Phase 6.

**Demo Quality:** The demo application is both a teaching tool and a test fixture. It must work flawlessly in both vulnerable and fixed modes with exact golden results.
