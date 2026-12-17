# Security model

RoleProof drives a real browser with real test accounts. These guards are enforced in code and
covered by the security tests `tests/security/S01`–`S12`.

## Target restrictions

- Only `http`/`https` to `localhost`, `127.0.0.1`, `[::1]`, `*.localhost`, `*.test`. URLs with
  credentials, other schemes, LAN and cloud-metadata addresses are rejected (exit 3). No bypass flag.
- Hostnames are resolved and **every** address must be loopback. The verified address is pinned:
  the browser connects through a per-context proxy that only connects to that address, so later DNS
  answers (rebinding) cannot redirect traffic.
- Every request **and every redirect hop** passes the guard (Playwright routing does not see redirect
  hops, so the proxy re-checks them). Redirects to non-loopback hosts are dropped.
- `roleproof doctor` warns when the target's `.env` database host is not local; `roleproof run` then
  needs an interactive confirmation and refuses in non-interactive mode (exit 3).

## Request restrictions

- POST only during login, to the target origin. After login: GET, HEAD, OPTIONS only.
  `network.readOnlyPosts` allows exact paths with a warning (side effects cannot be proven absent).
- WebSocket, service workers, popups (`window.open`) and downloads are blocked.
- `network.assetHosts`: GET for CSS, fonts and images only, fetched without cookies or authorization.
- No clicks besides the login form. GET routes that look risky (logout, delete, destroy, remove, pay,
  checkout, impersonate, sync, cron, reset, seed, migrate) are never visited unless their exact path is
  listed in `access.allowRiskyPaths`.

## Secrets and evidence

- Credentials come from environment variables / `.env.roleproof`; literal passwords in the config are
  rejected. Login state stays in memory; `storageState` is never written.
- Passwords, cookies, authorization headers, form input and response bodies are never logged or saved.
  Error messages are cut to one line, secrets replaced, URL query strings and fragments removed.
- Screenshots are masked (`report.maskSelectors`); when masking fails no screenshot is saved and the
  reason is recorded.
- `.roleproof/` files are 0600, folders 0700. Evidence paths are resolved inside the run folder;
  `..`, absolute paths and symlinks leaving it are refused.
- Target text is data: reports escape it, run.json and the fix prompt hold ids, paths, statuses and
  reason codes only.

## Local UI server

Binds `127.0.0.1` on a random port, random session token moved from the URL into an HttpOnly
SameSite=Strict cookie, Host and Origin validated, CSP without external sources (no remote scripts,
styles, fonts or images). Evidence is served only from inside the run folder. The policy editor's
save request needs a same-origin `Origin` header and JSON body, and only ever writes a draft.

## Policy approval

Approval needs an interactive terminal. There is no MCP tool and no UI button for it. It is a
procedural safeguard, **not** a security control: an agent or user with shell access can edit files.
Results without a matching approval are labelled PRELIMINARY and never called proven findings.

## Known limits

- A badly built app can still change data on GET. Use a disposable test database.
- HTTPS targets are tunnelled: the proxy enforces the host, not the HTTP method, for redirect hops of
  HTTPS targets (the route guard still enforces methods for page-initiated requests).
- Content from browser-internal traffic is blocked at the proxy and recorded as non-critical.
- Results cover only the pages, accounts, data and time listed. They are not a penetration test.

## Reporting a vulnerability

Open a private security advisory on the repository, or contact the maintainer directly. Do not include
real credentials or production data.
