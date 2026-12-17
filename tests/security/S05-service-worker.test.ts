import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runTests } from '../../src/engine/runner.ts';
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

describe('S05: service worker, WebSocket, popup', () => {
  let fixture: Fixture;
  let runs: Awaited<ReturnType<typeof tempRunsDir>>;

  beforeAll(async () => {
    fixture = await startFixture({
      pages: {
        '/sw-page': (_req, res) =>
          html(
            res,
            `<h1>SW Page</h1><script>
navigator.serviceWorker?.register('/sw.js').catch(() => null).finally(() =>
  navigator.serviceWorker.getRegistrations().then((r) => fetch('/sw-count-' + r.length), () => fetch('/sw-count-0')));
try { new WebSocket('ws://' + location.host + '/socket'); } catch {}
window.open('/popup-target');
</script>`,
          ),
        '/sw.js': (_req, res) => {
          res.writeHead(200, { 'content-type': 'text/javascript' });
          res.end('self.addEventListener("fetch", () => {});');
        },
      },
    });
    runs = await tempRunsDir();
    await runTests({
      config: fixtureConfig(fixture.url, {
        execution: { concurrency: 1, navigationTimeoutMs: 10_000, settleMs: 500 },
      }),
      policy: policyOf(fixtureRoute('sw', '/sw-page', 'SW Page')),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
    });
  }, 120_000);
  afterAll(async () => {
    await fixture.close();
    await runs.cleanup();
  });

  it('never fetches or registers the service worker', () => {
    const paths = fixture.hits.map((h) => h.path);
    expect(paths).not.toContain('/sw.js');
    expect(paths.filter((p) => p.startsWith('/sw-count-'))).toEqual(['/sw-count-0']);
  });

  it('never opens the WebSocket or loads the popup', () => {
    const paths = fixture.hits.map((h) => h.path);
    expect(paths).not.toContain('/socket');
    expect(paths).not.toContain('/popup-target');
  });
});
