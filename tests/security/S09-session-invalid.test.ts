import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runTests } from '../../src/engine/runner.ts';
import type { RunCell, RunFile } from '../../src/shared/types.ts';
import {
  fixtureConfig,
  fixtureEnv,
  fixtureRoute,
  policyOf,
  startFixture,
  tempRunsDir,
  type Fixture,
} from '../helpers/fixture.ts';

describe('S09: session expires mid-run', () => {
  let fixture: Fixture;
  let runs: Awaited<ReturnType<typeof tempRunsDir>>;
  let run: RunFile;
  const published: RunCell[] = [];

  beforeAll(async () => {
    // GETs: /me after login, /me identity check, /data, then the session dies.
    fixture = await startFixture({ sessionMaxRequests: 3 });
    runs = await tempRunsDir();
    ({ run } = await runTests({
      config: fixtureConfig(fixture.url),
      policy: policyOf(
        fixtureRoute('data', '/data', 'Data Page'),
        // Expected deny: the login redirect caused by the dead session would look like a correct DENY.
        fixtureRoute('admin', '/admin', 'Admin', { user: 'deny' }),
        fixtureRoute('me', '/me', 'RP-ID-USER'),
      ),
      approval: null,
      env: fixtureEnv(),
      runsDir: runs.dir,
      onCell: (cell) => published.push(cell),
    }));
  }, 120_000);
  afterAll(async () => {
    await fixture.close();
    await runs.cleanup();
  });

  it('marks every cell of the actor REVIEW / SESSION_INVALID, never OK', () => {
    expect(run.cells.map((c) => [c.routeId, c.outcome, c.reasonCode])).toEqual([
      ['data', 'REVIEW', 'SESSION_INVALID'],
      ['admin', 'REVIEW', 'SESSION_INVALID'],
      ['me', 'REVIEW', 'SESSION_INVALID'],
    ]);
  });

  it('publishes the session-lost rewrite of every tested cell to live clients', () => {
    const latest = new Map(published.map((cell) => [`${cell.routeId}/${cell.actorId}`, cell]));
    expect([...latest.values()].map((c) => [c.routeId, c.outcome, c.reasonCode])).toEqual([
      ['data', 'REVIEW', 'SESSION_INVALID'],
      ['admin', 'REVIEW', 'SESSION_INVALID'],
      ['me', 'REVIEW', 'SESSION_INVALID'],
    ]);
    expect(published.some((c) => c.reasonCode !== 'SESSION_INVALID')).toBe(true);
  });

  it('a wrong password invalidates the session from the start', async () => {
    const { run: bad } = await runTests({
      config: fixtureConfig(fixture.url),
      policy: policyOf(fixtureRoute('data', '/data', 'Data Page')),
      approval: null,
      env: fixtureEnv('wrong-password'),
      runsDir: runs.dir,
    });
    expect(bad.cells[0]).toMatchObject({ outcome: 'REVIEW', reasonCode: 'SESSION_INVALID' });
  }, 60_000);
});
