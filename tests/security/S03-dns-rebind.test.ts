import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runTests } from '../../src/engine/runner.ts';
import { NetworkGuard } from '../../src/engine/guard.ts';
import type { Resolver } from '../../src/shared/loopback.ts';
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

const evil: Resolver = async () => [{ address: '93.184.216.34', family: 4 }];

describe('S03: hostname resolving to non-loopback', () => {
  it('rejects evil.test before launching a browser', async () => {
    const { dir, cleanup } = await tempRunsDir();
    try {
      await expect(
        runTests({
          config: fixtureConfig('http://evil.test:8080'),
          policy: policyOf(fixtureRoute('r', '/', 'x')),
          approval: null,
          env: fixtureEnv(),
          runsDir: dir,
          resolver: evil,
        }),
      ).rejects.toMatchObject({ rule: 'TARGET_DNS_NOT_LOOPBACK' });
    } finally {
      await cleanup();
    }
  });

  it('guard blocks a *.test sub-request whose name resolves outside loopback', async () => {
    const guard = new NetworkGuard({
      targetOrigin: 'http://127.0.0.1:3000',
      assetHosts: [],
      readOnlyPosts: [],
      resolver: evil,
    });
    await expect(guard.decide('http://cdn.test/x.js', 'GET', 'script')).resolves.toEqual({
      action: 'block',
      reason: 'NON_LOOPBACK_HOST',
    });
    await expect(guard.decide('http://10.0.0.8/x', 'GET', 'fetch')).resolves.toEqual({
      action: 'block',
      reason: 'NON_LOOPBACK_HOST',
    });
    await expect(
      guard.decide('http://169.254.169.254/latest/meta-data', 'GET', 'fetch'),
    ).resolves.toMatchObject({ action: 'block' });
  });

  describe('rebinding after the first check', () => {
    let fixture: Fixture;
    let runs: Awaited<ReturnType<typeof tempRunsDir>>;
    let lookups = 0;

    beforeAll(async () => {
      fixture = await startFixture({
        pages: { '/pub': (_q, res) => html(res, '<h1>Public</h1>') },
      });
      runs = await tempRunsDir();
    });
    afterAll(async () => {
      await fixture.close();
      await runs.cleanup();
    });

    it('keeps using the verified loopback address when DNS later answers non-loopback', async () => {
      const port = new URL(fixture.url).port;
      const rebinding: Resolver = async () =>
        lookups++ === 0
          ? [{ address: '127.0.0.1', family: 4 }]
          : [{ address: '93.184.216.34', family: 4 }];
      const { run } = await runTests({
        config: fixtureConfig(`http://app.test:${port}`),
        policy: policyOf(
          fixtureRoute('pub', '/pub', 'Public'),
          fixtureRoute('me', '/me', 'RP-ID-USER'),
        ),
        approval: null,
        env: fixtureEnv(),
        runsDir: runs.dir,
        resolver: rebinding,
      });
      expect(lookups).toBe(1);
      expect(run.cells.map((c) => c.outcome)).toEqual(['OK', 'OK']);
    }, 120_000);
  });
});
