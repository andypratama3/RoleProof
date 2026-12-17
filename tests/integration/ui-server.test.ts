import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RunHub } from '../../src/server/hub.ts';
import { createUiApp, type UiState } from '../../src/server/http.ts';
import type { RunCell, RunFile } from '../../src/shared/types.ts';

const PORT = 45678;
const TOKEN = 'test-token-0123456789';
const ORIGIN = `http://127.0.0.1:${PORT}`;
const RUN_ID = '2026-12-16T00-00-00-000Z-abc123';
const COOKIE = `roleproof_${PORT}=${TOKEN}`;

function cell(routeId: string, actorId: string): RunCell {
  return {
    routeId,
    actorId,
    expected: 'deny',
    verdict: null,
    outcome: 'NOT_TESTED',
    reasonCode: 'NOT_TESTED',
    httpStatus: null,
    finalPath: null,
    redirectChain: [],
    evidenceChannel: 'none',
    markerVisible: false,
    denyTextVisible: false,
    canaryInDom: false,
    canaryInNetwork: false,
    bodyInspection: 'skipped',
    blockedRequests: 0,
    errorMessage: null,
    durationMs: null,
    screenshot: null,
    timestamp: '2026-12-16T00:00:00.000Z',
  };
}

const run: RunFile = {
  schemaVersion: 1,
  runId: RUN_ID,
  toolVersion: '0.1.0',
  product: 'Fixture',
  state: 'running',
  policyStatus: 'preliminary',
  policyHash: 'a'.repeat(64),
  targetOrigin: 'http://127.0.0.1:4310',
  startedAt: '2026-12-16T00:00:00.000Z',
  finishedAt: null,
  git: { commit: null, dirty: null },
  actors: [{ id: 'siswa_a', role: 'siswa', auth: 'form' }],
  routes: [{ id: 'rapor', name: 'Rapor', path: '/rapor/101', kind: 'object' }],
  cells: [cell('rapor', 'siswa_a')],
  limitations: [],
};

describe('local UI server', () => {
  let base: string;
  let root: string;
  let runsDir: string;
  let hub: RunHub;
  let app: Hono;

  const request = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
    app.request(`${ORIGIN}${path}`, {
      ...init,
      headers: { host: `127.0.0.1:${PORT}`, cookie: COOKIE, ...init.headers },
    });

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'rp-ui-'));
    root = join(base, 'project');
    runsDir = join(root, '.roleproof', 'runs');
    const uiDir = join(base, 'ui');
    await mkdir(join(uiDir, 'assets'), { recursive: true });
    await writeFile(join(uiDir, 'index.html'), '<!doctype html><div id="root"></div>');
    await writeFile(join(uiDir, 'assets', 'app.js'), 'console.log(1)');
    await mkdir(join(runsDir, RUN_ID, 'screenshots'), { recursive: true });
    await writeFile(join(runsDir, RUN_ID, 'screenshots', 'a.png'), 'PNGDATA');
    await writeFile(join(base, 'secret.png'), 'SECRET');
    await copyFile('demo/fixtures/roleproof.config.yaml', join(root, 'roleproof.config.yaml'));
    await copyFile('demo/fixtures/roleproof.policy.yaml', join(root, 'roleproof.policy.yaml'));
    await writeFile(join(root, '.roleproof', 'approval.json'), '{}');

    hub = new RunHub();
    hub.publish({ type: 'start', run });
    app = createUiApp({
      token: TOKEN,
      port: () => PORT,
      uiDir,
      runsDir,
      mode: 'live',
      demo: false,
      hub,
      project: { root },
    });
  });
  afterAll(() => rm(base, { recursive: true, force: true }));

  it('trades the URL token for an HttpOnly SameSite=Strict cookie and strips it from the URL', async () => {
    const res = await app.request(`${ORIGIN}/?token=${TOKEN}&record=1`, {
      headers: { host: `127.0.0.1:${PORT}` },
    });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/?record=1');
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`roleproof_${PORT}=${TOKEN}`);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Strict/i);
  });

  it('rejects requests without the session cookie or with a wrong token', async () => {
    expect(
      (await app.request(`${ORIGIN}/api/state`, { headers: { host: `127.0.0.1:${PORT}` } })).status,
    ).toBe(401);
    expect(
      (await app.request(`${ORIGIN}/?token=wrong`, { headers: { host: `127.0.0.1:${PORT}` } }))
        .status,
    ).toBe(403);
  });

  it('rejects a foreign Host (DNS rebinding) and a foreign Origin', async () => {
    expect((await request('/api/state', { headers: { host: `evil.test:${PORT}` } })).status).toBe(
      403,
    );
    expect(
      (await request('/api/state', { headers: { origin: 'https://evil.example' } })).status,
    ).toBe(403);
  });

  it('sends a CSP without external sources', async () => {
    const res = await request('/');
    expect(res.status).toBe(200);
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/https?:/);
  });

  it('state contains the live grid including cells published before the client connected', async () => {
    hub.publish({
      type: 'cell',
      runId: RUN_ID,
      cell: {
        ...cell('rapor', 'siswa_a'),
        verdict: 'ALLOW',
        outcome: 'LEAK',
        reasonCode: 'CANARY_EXPOSED',
      },
    });
    // Response bodies are untyped JSON; the server builds them from UiState.
    const state = (await (await request('/api/state')).json()) as UiState;
    expect(state.mode).toBe('live');
    expect(state.run?.routes[0]?.name).toBe('Rapor');
    expect(state.run?.cells[0]?.outcome).toBe('LEAK');
    expect(state.features).toEqual({ policy: true, compare: false });
  });

  it('SSE sends the full state first, then cell events', async () => {
    const res = await request('/api/events');
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    if (!res.body) throw new Error('SSE response has no body');
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    while (!text.includes('event: state')) text += (await reader.read()).value ?? '';
    expect(text).toContain('"routes":[{"id":"rapor"');
    hub.publish({
      type: 'cell',
      runId: RUN_ID,
      cell: { ...cell('rapor', 'siswa_a'), outcome: 'OK' },
    });
    while (!text.includes('event: cell')) text += (await reader.read()).value ?? '';
    expect(text).toContain('"outcome":"OK"');
    await reader.cancel();
  });

  it('serves evidence inside the run directory only', async () => {
    const ok = await request(`/api/evidence/${RUN_ID}/screenshots/a.png`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/png');
    for (const path of [
      `/api/evidence/${RUN_ID}/..%2F..%2F..%2F..%2Fsecret.png`,
      `/api/evidence/${RUN_ID}/screenshots/%2E%2E/%2E%2E/%2E%2E/%2E%2E/secret.png`,
      `/api/evidence/..%2F${RUN_ID}/screenshots/a.png`,
      `/api/evidence/${RUN_ID}/run.json`,
    ]) {
      // Dot segments may be normalized by the URL parser into another route (SPA fallback):
      // what matters is that no file outside the run directory is served.
      const res = await request(path);
      expect(res.headers.get('content-type'), path).not.toBe('image/png');
      expect(await res.text()).not.toContain('SECRET');
    }
  });

  it('serves built assets but not files outside the UI directory', async () => {
    expect((await request('/assets/app.js')).headers.get('content-type')).toContain('javascript');
    expect((await request('/assets/..%2F..%2Fsecret.png')).status).toBe(404);
  });

  it('policy editor saves a draft, voids approval and never approves', async () => {
    const before = (await (await request('/api/policy')).json()) as {
      routes: { id: string; expect: Record<string, string> }[];
    };
    const home = before.routes.find((r) => r.id === 'home');
    expect(home).toBeDefined();

    const res = await request('/api/policy', {
      method: 'PUT',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({
        routes: [
          { id: 'home', expect: { ...home?.expect, tamu: 'deny' }, marker: 'Beranda KelasKu' },
        ],
      }),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { status: string }).status).toBe('preliminary');
    expect(existsSync(join(root, '.roleproof', 'approval.json'))).toBe(false);
    const saved = parse(await readFile(join(root, 'roleproof.policy.yaml'), 'utf8')) as {
      routes: { id: string; expect: Record<string, string>; evidence: { marker?: string } }[];
    };
    const homeSaved = saved.routes.find((r) => r.id === 'home');
    expect(homeSaved?.expect.tamu).toBe('deny');
    expect(homeSaved?.evidence.marker).toBe('Beranda KelasKu');
  });

  it('policy editor rejects invalid edits and requests without Origin', async () => {
    const body = JSON.stringify({
      routes: [{ id: 'profil', expect: { ghost: 'allow' }, marker: null }],
    });
    const noOrigin = await request('/api/policy', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body,
    });
    expect(noOrigin.status).toBe(403);
    const invalid = await request('/api/policy', {
      method: 'PUT',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body,
    });
    expect(invalid.status).toBe(400);
    expect(((await invalid.json()) as { error: string }).error).toMatch(
      /marker or canary|unknown actor/,
    );
  });
});
