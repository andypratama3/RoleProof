# Evidence

Verification log for the repository. Commands run from the project root on the stated date.
Keep entries short: what was checked, the command, and the result.

## 0.1.0 — 2026-12-17

| Check | Command | Result |
|---|---|---|
| Typecheck (TS 7.0.2) | `npm run typecheck` | pass, 0 errors |
| Typecheck (UI) | `npm run typecheck:ui` | pass, 0 errors |
| Lint | `npm run lint` | pass, 0 problems |
| Format | `npx prettier --check .` | pass |
| Tests | `npx vitest run` | 30 files, 257 tests passed |
| Golden demo | `roleproof demo` | 42 OK, 7 LEAK, 1 BLOCKED, 0 REVIEW (exit 1) |
| Golden demo fixed | `roleproof demo --fixed` | 50 OK (exit 0) |
| Packaged CLI | tarball install in a clean dir, then `roleproof demo`, `roleproof report`, `roleproof demo --fixed` | pass |
| Partial re-test | `roleproof run --from <id> --only-failed` | 50 cells, 50 screenshots present, 0 missing files |
| UI smoke | Playwright headless on replay: Live / Policy / Compare tabs | pass, 0 console errors, no horizontal overflow at 390px |
| Record mode | Playwright 1080x1920 `?record=1`: safe areas, row tracks, overflow | pass: last row bottom 1354 ≤ main bottom 1560, canvas 1080x1920, no scroll |
| Keyboard grid | Playwright: Arrow/Home/End on cell buttons, Enter opens detail, Escape closes, tab arrows | pass: focus 1/0, detail opens/closes, active tab moves |
| Proxy response headers | `tests/integration/proxy.test.ts` chunked upstream | pass: single `transfer-encoding`/`connection`, body `hello` intact |
| Session-lost publish | `tests/security/S09-session-invalid.test.ts` | pass: every tested cell republished REVIEW/SESSION_INVALID |
| MCP full cycle | `tests/integration/mcp.test.ts` "MCP full run cycle" | pass: run → poll `completed` → 1/1 cells → report file written |
| Observer crash | `tests/unit/observer.test.ts` | pass: throwing `page.content()` becomes `TARGET_ERROR`, not a rejection |
| Run pool | `tests/unit/runner-pool.test.ts` | pass: failed lane stops, survivor drains queue, rejection last; peak concurrency = limit |

Verdict coverage: `src/engine/verdict.ts` stays at 100% statements / branches / functions / lines
(thresholds enforced in `vitest.config.ts`).
