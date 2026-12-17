import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runTests } from '../../src/engine/runner.ts';
import { MAX_BODY_BYTES } from '../../src/shared/constants.ts';
import { cellKey, runFileSchema } from '../../src/shared/types.ts';
import {
  fixtureConfig,
  fixtureEnv,
  fixtureRoute,
  html,
  policyOf,
  startFixture,
  tempRunsDir,
  type Fixture,
} from '../helpers/fixture.ts';

describe('engine integration', () => {
  let fixture: Fixture;
  let runs: Awaited<ReturnType<typeof tempRunsDir>>;
  const assetCookies: (string | undefined)[] = [];

  beforeAll(async () => {
    fixture = await startFixture({
      pages: {
        '/big': (_req, res) =>
          html(
            res,
            `<h1>Big Page</h1><script>fetch('/big.json').then(r => r.text()).catch(() => null)</script>`,
          ),
        '/big.json': (_req, res) => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ pad: 'x'.repeat(MAX_BODY_BYTES), canary: 'RP-CANARY-BIG' }));
        },
        '/with-asset': (_req, res) =>
          html(
            res,
            `<h1>Asset Page</h1><img src="http://localhost:${new URL(fixture.url).port}/logo.png">`,
          ),
        '/logo.png': (req, res) => {
          assetCookies.push(req.headers.cookie);
          res.writeHead(200, { 'content-type': 'image/png' });
          res.end();
        },
        '/slow': (_req, res) => setTimeout(() => html(res, '<h1>Slow</h1>'), 5_000),
        '/denied': (_req, res) => html(res, '<h1>Akses ditolak</h1>'),
        // The guard blocks this hop, so page.goto() throws while the session stays valid.
        '/boom': (_req, res) => {
          res.writeHead(302, { location: 'http://example.com/steal' });
          res.end();
        },
      },
    });
    runs = await tempRunsDir();
  });
  afterAll(async () => {
    await fixture.close();
    await runs.cleanup();
  });

  it('marks oversized bodies as incomplete -> BODY_INCOMPLETE, never OK', async () => {
    const route = {
      ...fixtureRoute('big', '/big', 'Big Page'),
      evidence: { marker: 'Big Page', canary: 'RP-CANARY-BIG' },
    };
    const { run } = await runTests({
      config: fixtureConfig(fixture.url),
      policy: policyOf(route),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    });
    expect(run.cells[0]).toMatchObject({
      bodyInspection: 'incomplete',
      outcome: 'REVIEW',
      reasonCode: 'BODY_INCOMPLETE',
    });
  }, 60_000);

  it('fetches assetHosts images without cookies', async () => {
    const config = fixtureConfig(fixture.url, {
      network: { assetHosts: ['localhost'], readOnlyPosts: [] },
    });
    const { run } = await runTests({
      config,
      policy: policyOf(fixtureRoute('asset', '/with-asset', 'Asset Page')),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    });
    expect(run.cells[0]?.outcome).toBe('OK');
    expect(assetCookies.length).toBeGreaterThan(0);
    expect(assetCookies.every((c) => c === undefined)).toBe(true);
  }, 60_000);

  it('skips the screenshot and records why when masking fails', async () => {
    const config = fixtureConfig(fixture.url, {
      report: { language: 'id', maskSelectors: ['::not-a-selector(('] },
    });
    const { run } = await runTests({
      config,
      policy: policyOf(fixtureRoute('data', '/data', 'Data Page')),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    });
    expect(run.cells[0]).toMatchObject({ outcome: 'OK', screenshot: null });
    expect(
      run.limitations.some((l) => l.startsWith('Screenshot user/data not saved: MASK_FAILED')),
    ).toBe(true);
  }, 60_000);

  it('writes a valid run.json and 0600 screenshots in 0700 directories', async () => {
    const { run, runDir } = await runTests({
      config: fixtureConfig(fixture.url),
      policy: policyOf(
        fixtureRoute('data', '/data', 'Data Page'),
        fixtureRoute('missing', '/data', 'x', {}),
      ),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    });
    expect(runFileSchema.safeParse(run).success).toBe(true);
    expect(run.cells[1]).toMatchObject({
      outcome: 'NOT_TESTED',
      reasonCode: 'NO_EXPECTATION',
      expected: null,
    });
    const shot = run.cells[0]?.screenshot?.path ?? '';
    expect(shot).toBe('screenshots/user__data.png');
    if (process.platform !== 'win32') {
      expect((await stat(join(runDir, shot))).mode & 0o777).toBe(0o600);
      expect((await stat(join(runDir, 'run.json'))).mode & 0o777).toBe(0o600);
      expect((await stat(runDir)).mode & 0o777).toBe(0o700);
    }
  }, 60_000);

  it('partial re-test copies the screenshot of a carried cell into the new run', async () => {
    const policy = policyOf(
      fixtureRoute('data', '/data', 'Data Page'),
      fixtureRoute('secret', '/data', 'Data Page', { user: 'deny' }),
    );
    const input = {
      config: fixtureConfig(fixture.url),
      policy,
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    };
    const first = await runTests(input);
    expect(first.run.cells.map((c) => c.outcome)).toEqual(['OK', 'LEAK']);

    const second = await runTests({
      ...input,
      only: {
        keys: new Set([cellKey('secret', 'user')]),
        previous: first.run,
        previousDir: first.runDir,
      },
    });
    const carried = second.run.cells[0];
    expect(carried).toMatchObject({ routeId: 'data', outcome: 'OK' });
    expect(carried?.screenshot).not.toBeNull();
    const bytes = await readFile(join(second.runDir, carried?.screenshot?.path ?? ''));
    expect(bytes.length).toBeGreaterThan(0);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(carried?.screenshot?.sha256);
    expect(second.run.limitations.some((l) => l.includes('could not be carried over'))).toBe(false);
  }, 60_000);

  it('publishes positive-control rewrites to live clients', async () => {
    const seen: { routeId: string; outcome: string; reasonCode: string }[] = [];
    const { run } = await runTests({
      config: fixtureConfig(fixture.url),
      // No ALLOW baseline and a DENY/DENY_TEXT cell, so the control rewrites it to REVIEW.
      policy: policyOf(fixtureRoute('secret', '/denied', 'Dashboard', { user: 'deny' })),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
      onCell: (cell) => seen.push({ ...cell }),
    });
    expect(run.cells[0]).toMatchObject({ verdict: 'DENY', outcome: 'REVIEW' });
    expect(run.cells[0]?.reasonCode).toBe('DENY_TEXT+BASELINE_UNPROVEN');
    const last = seen.at(-1);
    expect(last).toMatchObject({
      routeId: 'secret',
      outcome: 'REVIEW',
      reasonCode: 'DENY_TEXT+BASELINE_UNPROVEN',
    });
    expect(seen.length).toBeGreaterThan(1);
  }, 60_000);

  it('Ctrl+C: closes the browser, saves state cancelled, leaves the rest NOT_TESTED', async () => {
    const controller = new AbortController();
    const policy = policyOf(
      fixtureRoute('slow', '/slow', 'Slow'),
      fixtureRoute('data', '/data', 'Data Page'),
    );
    setTimeout(() => controller.abort(), 1_500);
    const { run } = await runTests({
      config: fixtureConfig(fixture.url),
      policy,
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
      signal: controller.signal,
    });
    expect(run.state).toBe('cancelled');
    expect(run.finishedAt).not.toBeNull();
    expect(run.cells.map((c) => [c.outcome, c.reasonCode])).toEqual([
      ['NOT_TESTED', 'CANCELLED'],
      ['NOT_TESTED', 'CANCELLED'],
    ]);
  }, 60_000);

  it('gives actor ids that differ only in punctuation distinct screenshot files', async () => {
    const config = fixtureConfig(fixture.url, {
      actors: [
        { id: 'a/b', role: 'user', auth: 'none' },
        { id: 'a_b', role: 'user', auth: 'none' },
      ],
    });
    const { run, runDir } = await runTests({
      config,
      policy: policyOf(
        fixtureRoute('data', '/data', 'Data Page', { 'a/b': 'allow', a_b: 'allow' }),
      ),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    });
    const paths = run.cells.map((c) => c.screenshot?.path);
    expect(paths).toEqual(['screenshots/a~2Fb__data.png', 'screenshots/a_b__data.png']);
    for (const path of paths)
      expect((await stat(join(runDir, path ?? ''))).size).toBeGreaterThan(0);
  }, 60_000);

  it('skips the screenshot and says why when the page did not load', async () => {
    const { run } = await runTests({
      config: fixtureConfig(fixture.url),
      policy: policyOf(fixtureRoute('boom', '/boom', 'Boom')),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    });
    expect(run.cells[0]).toMatchObject({
      outcome: 'REVIEW',
      verdict: 'ERROR',
      reasonCode: 'TARGET_ERROR',
      screenshot: null,
    });
    expect(
      run.limitations.some((l) =>
        l.startsWith('Screenshot user/boom not saved: the page did not load'),
      ),
    ).toBe(true);
  }, 60_000);

  it('re-tests a carried cell that the previous run never tested', async () => {
    const policy = policyOf(
      fixtureRoute('data', '/data', 'Data Page'),
      fixtureRoute('secret', '/data', 'Data Page', { user: 'deny' }),
    );
    const input = {
      config: fixtureConfig(fixture.url),
      policy,
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    };
    const first = await runTests(input);
    const [firstCell, secondCell] = first.run.cells;
    if (!firstCell || !secondCell) throw new Error('expected two cells');
    const untested = {
      ...firstCell,
      verdict: null,
      outcome: 'NOT_TESTED' as const,
      reasonCode: 'NOT_TESTED',
      screenshot: null,
    };
    const previous = { ...first.run, cells: [untested, secondCell] };
    const second = await runTests({
      ...input,
      only: {
        keys: new Set([cellKey('secret', 'user')]),
        previous,
        previousDir: first.runDir,
      },
    });
    expect(second.run.cells[0]).toMatchObject({
      routeId: 'data',
      verdict: 'ALLOW',
      outcome: 'OK',
      reasonCode: 'MARKER_VISIBLE',
    });
  }, 60_000);
});
