# RoleProof

Log in as everyone. Prove who can open what — on **local** web apps only.

RoleProof logs in as each test account, opens each route in Chromium, and computes a deterministic
verdict per route × actor (OK / LEAK / BLOCKED / REVIEW) with screenshots, then writes DOCX (ID + EN),
HTML and a fix prompt for coding agents. It ships a demo app (KelasKu), a CLI, an MCP server and an
agent skill.

```bash
npm install
npx playwright install chromium
npm run build
node dist/src/cli/index.js demo            # 42 OK, 7 LEAK, 1 BLOCKED (exit 1)
node dist/src/cli/index.js demo --fixed    # 50 OK (exit 0)
node dist/src/cli/index.js report
```

From a source checkout without building, use `npm run roleproof -- <command>` (Node runs the
TypeScript directly); the live grid then needs `npm run build:ui`.

## Documentation

| File | Contents |
|---|---|
| [QUICKSTART.md](QUICKSTART.md) | Source checkout, demo, live grid, troubleshooting |
| [docs/README-EN.md](docs/README-EN.md) | Full English guide: config, policy, discovery, reports, MCP |
| [docs/README-ID.md](docs/README-ID.md) | Panduan lengkap Bahasa Indonesia |
| [SECURITY.md](SECURITY.md) | Enforced guards, evidence handling, known limits |
| [docs/PRD.md](docs/PRD.md) | Product requirements and verdict rules (source of truth) |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Non-obvious engineering decisions and their reasons |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | Verification log for the current release |
| [docs/BUG-LOG.md](docs/BUG-LOG.md) | Bug progress log: each fix and its proof, known gaps |
| [CHANGELOG.md](CHANGELOG.md) | What changed in this release |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Rules that must not change, required checks |
| [skills/roleproof/SKILL.md](skills/roleproof/SKILL.md) | Agent skill used through MCP |

`.kiro/specs/roleproof-v1/` holds the design, requirement and task breakdown the implementation was
built from. It is reference material, not a second copy of the docs above.

## Repository layout

```text
src/        CLI, config, discovery, engine (browser/guard/verdict), reports, local UI server, MCP
ui/         React + Vite grid, cell detail, policy editor, compare, 9:16 record mode
demo/       KelasKu demo app (vulnerable and fixed) and its fixtures
tests/      unit, integration, security (S01–S12), golden
docs/       guides, PRD, decisions, evidence, bug log
skills/     agent skill; .claude-plugin/ and .mcp.json wire it into Claude Code
```

## Checks

```bash
npm run typecheck && npm run typecheck:ui && npm run lint && npm run format:check
npm test        # unit, integration, golden, security (needs Chromium)
npm run build   # dist/src (CLI, MCP) + dist/ui
```

These results cover only the listed pages, accounts, data and time. They do not prove that the
application is free of vulnerabilities.
