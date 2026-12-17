# Contributing

1. Node.js ≥ 22.18, then `npm install` and `npx playwright install chromium`.
2. Before a pull request:

```bash
npm run typecheck
npm run lint
npm test               # unit, integration, golden, security
npm run build
```

Rules that are not up for debate (see `docs/DECISIONS.md`):

- `src/engine/verdict.ts` stays a pure function with 100% coverage. Do not change the 13 rules or
  their order.
- The golden results are fixed: vulnerable 42 OK / 7 LEAK / 1 BLOCKED / 0 REVIEW, fixed 50 OK.
- No option to test non-loopback targets. No approval path other than the interactive terminal.
- CLI, UI and MCP call the same services; do not copy logic.
- Record non-obvious choices in `docs/DECISIONS.md` and verification in `docs/EVIDENCE.md`.
