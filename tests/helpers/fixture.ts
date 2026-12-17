import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Config, Policy, Route } from '../../src/config/schema.ts';

export interface Hit {
  method: string;
  path: string;
  afterLogin: boolean;
}

export interface FixtureOptions {
  password?: string;
  cookieValue?: () => string;
  /** Invalidate a session after this many authenticated GETs. */
  sessionMaxRequests?: number;
  pages?: Record<string, (req: IncomingMessage, res: ServerResponse) => void>;
}

export interface Fixture {
  url: string;
  hits: Hit[];
  close(): Promise<void>;
}

export const USERNAME = 'fixture_user';

export function html(res: ServerResponse, body: string, status = 200, title = 'Fixture'): void {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`);
}

/** Small target app for security tests: form login, an identity page and custom pages. */
export async function startFixture(options: FixtureOptions = {}): Promise<Fixture> {
  const password = options.password ?? 'fixture-pass';
  const sessions = new Map<string, number>();
  const hits: Hit[] = [];
  let loggedIn = false;

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://fixture.invalid');
    hits.push({ method: req.method ?? '', path: url.pathname, afterLogin: loggedIn });
    const sid = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    let valid = sid !== undefined && sessions.has(sid);
    if (valid && sid && req.method === 'GET') {
      const count = (sessions.get(sid) ?? 0) + 1;
      sessions.set(sid, count);
      if (options.sessionMaxRequests !== undefined && count > options.sessionMaxRequests) {
        sessions.delete(sid);
        valid = false;
      }
    }

    if (url.pathname === '/login' && req.method === 'POST') {
      let raw = '';
      req.on('data', (c) => (raw += String(c)));
      req.on('end', () => {
        const form = new URLSearchParams(raw);
        if (form.get('username') !== USERNAME || form.get('password') !== password)
          return html(res, 'bad', 401);
        const id = options.cookieValue?.() ?? randomBytes(8).toString('hex');
        sessions.set(id, 0);
        loggedIn = true;
        res.writeHead(302, { location: '/me', 'set-cookie': `sid=${id}; HttpOnly; Path=/` });
        res.end();
      });
      return;
    }
    if (url.pathname === '/login') {
      return html(
        res,
        `<form method="post" action="/login"><input name="username"><input name="password" type="password"><button type="submit">Login</button></form>`,
      );
    }
    const page = options.pages?.[url.pathname];
    if (page) return page(req, res);
    if (!valid) {
      res.writeHead(302, { location: '/login' });
      return res.end();
    }
    if (url.pathname === '/me') return html(res, '<h1>Me</h1><p>RP-ID-USER</p>');
    if (url.pathname === '/data') return html(res, '<h1>Data Page</h1>');
    html(res, 'Not found', 404);
  });

  const listening = Promise.withResolvers<undefined>();
  server.once('error', listening.reject);
  server.listen(0, '127.0.0.1', () => listening.resolve(undefined));
  await listening.promise;
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    hits,
    close() {
      const closed = Promise.withResolvers<undefined>();
      server.closeAllConnections();
      server.close(() => closed.resolve(undefined));
      return closed.promise;
    },
  };
}

export function fixtureConfig(baseUrl: string, overrides: Partial<Config> = {}): Config {
  return {
    version: 1,
    product: 'Fixture',
    target: { baseUrl, stack: 'generic', environment: 'local' },
    login: {
      path: '/login',
      usernameSelector: 'input[name="username"]',
      passwordSelector: 'input[name="password"]',
      submitSelector: 'button[type="submit"]',
      timeoutMs: 10_000,
    },
    actors: [
      {
        id: 'user',
        role: 'user',
        auth: 'form',
        usernameEnv: 'RP_FIX_USER',
        passwordEnv: 'RP_FIX_PASS',
        identity: { path: '/me', text: 'RP-ID-USER' },
      },
    ],
    network: { assetHosts: [], readOnlyPosts: [] },
    access: { loginPaths: ['/login'], denyTexts: ['Akses ditolak'] },
    execution: { concurrency: 1, navigationTimeoutMs: 10_000, settleMs: 0 },
    report: { language: 'id', maskSelectors: ['input[type="password"]'] },
    ...overrides,
  };
}

export function fixtureRoute(
  id: string,
  path: string,
  marker: string,
  expect: Route['expect'] = { user: 'allow' },
): Route {
  return { id, name: id, path, kind: 'list', source: 'manual', evidence: { marker }, expect };
}

export function policyOf(...routes: Route[]): Policy {
  return { version: 1, routes };
}

export function fixtureEnv(password = 'fixture-pass'): Record<string, string> {
  return { RP_FIX_USER: USERNAME, RP_FIX_PASS: password };
}

export async function tempRunsDir(): Promise<{ dir: string; cleanup(): Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'rp-sec-'));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}
