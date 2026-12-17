import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runTests } from '../../src/engine/runner.ts';
import type { RunFile } from '../../src/shared/types.ts';
import {
  fixtureConfig,
  fixtureEnv,
  fixtureRoute,
  policyOf,
  tempRunsDir,
} from '../helpers/fixture.ts';

/**
 * B20: apps that never go idle (SSE, polling) or paint their evidence after DOM ready. Waiting for
 * `networkidle` used to turn every such cell into REVIEW/SESSION_INVALID or TARGET_ERROR.
 */
interface Apps {
  url: string;
  close(): Promise<void>;
}

function page(res: ServerResponse, body: string): void {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><body>${body}</body></html>`);
}

const SHELL = (script: string): string =>
  `<!doctype html><html><body><div id="root">loading</div><script>${script}</script></body></html>`;

async function startApps(): Promise<Apps> {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://apps.invalid');
    const authed = (req.headers.cookie ?? '').includes('sid=ok');

    if (url.pathname === '/stream') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      res.write(': open\n\n');
      return; // stays open: the page never reaches networkidle
    }
    if (url.pathname === '/api/me') {
      res.writeHead(authed ? 200 : 401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(authed ? { id: 'user' } : { error: 'unauthorized' }));
    }
    if (url.pathname === '/api/login' && req.method === 'POST') {
      req.resume();
      req.on('end', () => {
        setTimeout(() => {
          res.writeHead(200, {
            'content-type': 'application/json',
            'set-cookie': 'sid=ok; HttpOnly; Path=/',
          });
          res.end(JSON.stringify({ ok: true }));
        }, 200);
      });
      return;
    }
    if (url.pathname === '/login') {
      return page(
        res,
        '<form id="f"><input name="username"><input name="password" type="password"><button type="submit">Login</button></form>',
      );
    }
    if (url.pathname === '/me') return page(res, '<h1>Me</h1><p>RP-ID-USER</p>');
    if (url.pathname === '/streamed') {
      return page(res, '<h1>Dashboard</h1><script>new EventSource("/stream")</script>');
    }
    if (url.pathname === '/late') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(
        SHELL(
          'setTimeout(function () { document.getElementById("root").textContent = "Dashboard"; }, 800)',
        ),
      );
    }
    if (url.pathname === '/spa-login') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      // A client-side login: the session request outlives `domcontentloaded`.
      return res.end(
        SHELL(
          `(async function () {
             const me = await fetch('/api/me');
             const form = document.getElementById('root');
             if (!me.ok) {
               form.innerHTML = '<form id="f"><input name="username"><input name="password" type="password"><button type="submit">Login</button></form>';
               document.getElementById('f').addEventListener('submit', async (event) => {
                 event.preventDefault();
                 await fetch('/api/login', { method: 'POST', body: 'x' });
                 history.pushState({}, '', '/spa-login');
                 document.getElementById('root').innerHTML = '<h1>Dashboard</h1><p>RP-ID-USER</p>';
               });
               return;
             }
             form.innerHTML = '<h1>Dashboard</h1><p>RP-ID-USER</p>';
           })();`,
        ),
      );
    }
    res.writeHead(404);
    res.end('not found');
  });
  const listening = Promise.withResolvers<undefined>();
  server.once('error', listening.reject);
  server.listen(0, '127.0.0.1', () => listening.resolve(undefined));
  await listening.promise;
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close(): Promise<void> {
      const closed = Promise.withResolvers<undefined>();
      server.closeAllConnections();
      server.close(() => closed.resolve(undefined));
      return closed.promise;
    },
  };
}

describe('navigation on apps that never idle (B20)', () => {
  let apps: Apps;
  let runs: Awaited<ReturnType<typeof tempRunsDir>>;
  let run: RunFile;

  beforeAll(async () => {
    apps = await startApps();
    runs = await tempRunsDir();
    const config = fixtureConfig(apps.url);
    config.execution.navigationTimeoutMs = 5000;
    config.execution.markerTimeoutMs = 3000;
    config.login.timeoutMs = 5000;
    ({ run } = await runTests({
      config,
      policy: policyOf(
        fixtureRoute('streamed', '/streamed', 'Dashboard'),
        fixtureRoute('late', '/late', 'Dashboard'),
      ),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    }));
  }, 120_000);

  afterAll(async () => {
    await apps.close();
    await runs.cleanup();
  });

  it('does not time out on a page holding an SSE connection open', () => {
    expect(run.cells.map((c) => [c.routeId, c.outcome, c.reasonCode])).toEqual([
      ['streamed', 'OK', 'MARKER_VISIBLE'],
      ['late', 'OK', 'MARKER_VISIBLE'],
    ]);
  });

  it('records the SSE page as a 2xx document with its marker visible', () => {
    const cell = run.cells[0];
    expect(cell).toMatchObject({ httpStatus: 200, markerVisible: true, errorMessage: null });
  });

  it('keeps the session when the login is a client-side fetch', async () => {
    const config = fixtureConfig(`${apps.url}`);
    config.login.path = '/spa-login';
    config.login.timeoutMs = 5000;
    config.execution.navigationTimeoutMs = 5000;
    const { run: spa } = await runTests({
      config,
      policy: policyOf(fixtureRoute('spa', '/spa-login', 'Dashboard')),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    });
    expect(spa.cells[0]).toMatchObject({ outcome: 'OK', reasonCode: 'MARKER_VISIBLE' });
  }, 60_000);
});
