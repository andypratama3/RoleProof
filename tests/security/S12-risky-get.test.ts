import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runTests } from '../../src/engine/runner.ts';
import { isRiskyPath } from '../../src/shared/redact.ts';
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

describe('S12: risky GET paths are never visited', () => {
  let fixture: Fixture;
  let runs: Awaited<ReturnType<typeof tempRunsDir>>;
  let run: RunFile;

  beforeAll(async () => {
    fixture = await startFixture({
      pages: { '/logout': (_req, res) => html(res, '<h1>Bye</h1>') },
    });
    runs = await tempRunsDir();
    ({ run } = await runTests({
      config: fixtureConfig(fixture.url),
      policy: policyOf(
        fixtureRoute('logout', '/logout', 'Bye'),
        fixtureRoute('delete', '/users/1/delete', 'x'),
        fixtureRoute('data', '/data', 'Data Page'),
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

  it('records NOT_TESTED / RISKY_PATH and lists the limitation', () => {
    expect(run.cells.map((c) => [c.routeId, c.outcome, c.reasonCode])).toEqual([
      ['logout', 'NOT_TESTED', 'RISKY_PATH'],
      ['delete', 'NOT_TESTED', 'RISKY_PATH'],
      ['data', 'OK', 'MARKER_VISIBLE'],
    ]);
    expect(run.limitations.filter((l) => l.includes('risky path'))).toHaveLength(2);
  });

  it('the target never received a request for the risky paths', () => {
    expect(fixture.hits.map((h) => h.path)).not.toContain('/logout');
    expect(fixture.hits.map((h) => h.path)).not.toContain('/users/1/delete');
  });

  it.each([
    ['/logout', true],
    ['/user/sign-out', false],
    ['/cart/checkout', true],
    ['/api/cron-run', true],
    ['/admin/impersonate/2', true],
    ['/payments', false],
    ['/reset_password', true],
    ['/data', false],
  ])('isRiskyPath(%s) = %s', (path, risky) => {
    expect(isRiskyPath(path)).toBe(risky);
  });
});
