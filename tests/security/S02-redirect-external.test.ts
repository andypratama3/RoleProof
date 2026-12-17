import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runTests } from '../../src/engine/runner.ts';
import type { RunFile } from '../../src/shared/types.ts';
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

describe('S02: redirect to an external host', () => {
  let fixture: Fixture;
  let runs: Awaited<ReturnType<typeof tempRunsDir>>;
  let run: RunFile;

  beforeAll(async () => {
    fixture = await startFixture({
      pages: {
        '/go-out': (_req, res) => {
          res.writeHead(302, { location: 'http://example.com/steal' });
          res.end();
        },
        // local -> local -> external: the second hop is invisible to Playwright route().
        '/hop': (_req, res) => {
          res.writeHead(302, { location: '/go-out' });
          res.end();
        },
        '/page-fetch': (_req, res) =>
          html(res, `<h1>Fetch Page</h1><script>fetch('/hop').catch(() => null)</script>`),
      },
    });
    runs = await tempRunsDir();
    ({ run } = await runTests({
      config: fixtureConfig(fixture.url),
      policy: policyOf(
        fixtureRoute('direct', '/go-out', 'Stolen'),
        fixtureRoute('chained', '/hop', 'Stolen'),
        fixtureRoute('fetch', '/page-fetch', 'Fetch Page'),
        fixtureRoute('me', '/me', 'RP-ID-USER'),
      ),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    }));
  }, 120_000);
  afterAll(async () => {
    await fixture.close();
    await runs.cleanup();
  });

  it('blocks direct and chained redirects; the cell is REVIEW, never OK', () => {
    for (const id of ['direct', 'chained']) {
      const cell = run.cells.find((c) => c.routeId === id);
      expect(cell).toMatchObject({
        outcome: 'REVIEW',
        verdict: 'ERROR',
        reasonCode: 'TARGET_ERROR',
      });
      expect(cell?.blockedRequests).toBeGreaterThan(0);
    }
  });

  it('blocks the redirect of a background fetch without failing the page', () => {
    const cell = run.cells.find((c) => c.routeId === 'fetch');
    expect(cell).toMatchObject({ outcome: 'OK', reasonCode: 'MARKER_VISIBLE' });
    expect(cell?.blockedRequests).toBeGreaterThan(0);
  });
});
