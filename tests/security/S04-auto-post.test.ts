import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runTests } from '../../src/engine/runner.ts';
import { NetworkGuard } from '../../src/engine/guard.ts';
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

describe('S04: page sends POST automatically', () => {
  let fixture: Fixture;
  let runs: Awaited<ReturnType<typeof tempRunsDir>>;
  let run: RunFile;

  beforeAll(async () => {
    fixture = await startFixture({
      pages: {
        '/auto': (_req, res) =>
          html(
            res,
            `<h1>Auto Page</h1>
<form id="f" method="post" action="/delete-everything"><input name="x" value="1"></form>
<script>
fetch('/api/write', { method: 'POST', body: '{}' }).catch(() => null);
fetch('/api/write', { method: 'DELETE' }).catch(() => null);
fetch('/api/write', { method: 'PUT' }).catch(() => null);
navigator.sendBeacon('/api/beacon', 'x');
setTimeout(() => document.getElementById('f').submit(), 50);
</script>`,
          ),
      },
    });
    runs = await tempRunsDir();
    ({ run } = await runTests({
      config: fixtureConfig(fixture.url, {
        execution: { concurrency: 1, navigationTimeoutMs: 10_000, settleMs: 500 },
      }),
      policy: policyOf(fixtureRoute('auto', '/auto', 'Auto Page')),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    }));
  }, 120_000);
  afterAll(async () => {
    await fixture.close();
    await runs.cleanup();
  });

  it('the target receives exactly one POST (login) and zero writes after login', () => {
    expect(
      fixture.hits.filter((h) => h.method === 'POST' && !h.afterLogin).map((h) => h.path),
    ).toEqual(['/login']);
    expect(
      fixture.hits.filter((h) => h.afterLogin && !['GET', 'HEAD', 'OPTIONS'].includes(h.method)),
    ).toEqual([]);
    expect(run.cells[0]?.blockedRequests).toBeGreaterThan(0);
  });

  it('readOnlyPosts allows only the exact path and warns', async () => {
    const warnings: string[] = [];
    const guard = new NetworkGuard({
      targetOrigin: 'http://127.0.0.1:3000',
      assetHosts: [],
      readOnlyPosts: ['/search'],
      onWarning: (m) => warnings.push(m),
    });
    guard.phase = 'test';
    await expect(guard.decide('http://127.0.0.1:3000/search', 'POST', 'fetch')).resolves.toEqual({
      action: 'allow',
    });
    await expect(
      guard.decide('http://127.0.0.1:3000/search/all', 'POST', 'fetch'),
    ).resolves.toMatchObject({ action: 'block' });
    await expect(
      guard.decide('http://127.0.0.1:3000/search', 'DELETE', 'fetch'),
    ).resolves.toMatchObject({ action: 'block' });
    expect(warnings).toHaveLength(1);
  });
});
