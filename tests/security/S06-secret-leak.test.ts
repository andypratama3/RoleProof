import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runTests } from '../../src/engine/runner.ts';
import { sanitizeMessage, stripUrl } from '../../src/shared/redact.ts';
import {
  fixtureConfig,
  fixtureEnv,
  fixtureRoute,
  policyOf,
  startFixture,
  tempRunsDir,
  type Fixture,
} from '../helpers/fixture.ts';

const PASSWORD = 'SECRET_SENTINEL_PASS_7f3a91';
const COOKIE = 'SECRET_SENTINEL_COOKIE_c0ffee';

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
}

describe('S06: secrets never reach output', () => {
  let fixture: Fixture;
  let runs: Awaited<ReturnType<typeof tempRunsDir>>;
  const logs: string[] = [];
  let runJson = '';

  beforeAll(async () => {
    fixture = await startFixture({ password: PASSWORD, cookieValue: () => COOKIE });
    runs = await tempRunsDir();
    const { run, runDir } = await runTests({
      config: fixtureConfig(fixture.url),
      policy: policyOf(
        fixtureRoute('data', '/data?token=QUERY_SECRET#frag', 'Data Page'),
        fixtureRoute('missing', '/nope', 'x'),
        fixtureRoute('me', '/me', 'RP-ID-USER'),
      ),
      approval: null,
      env: fixtureEnv(PASSWORD),
      runsDir: runs.dir,
      log: (m) => logs.push(m),
    });
    runJson = JSON.stringify(run) + (await readFile(join(runDir, 'run.json'), 'utf8'));
  }, 120_000);
  afterAll(async () => {
    await fixture.close();
    await runs.cleanup();
  });

  it('logged in with the sentinel password (control)', () => {
    expect(fixture.hits.some((h) => h.afterLogin && h.path === '/data')).toBe(true);
  });

  it('password, cookie and query string appear in no run file and no log line', async () => {
    const files = await listFiles(runs.dir);
    expect(files.some((f) => f.endsWith('.png'))).toBe(true);
    const everything = [
      runJson,
      logs.join('\n'),
      ...(await Promise.all(files.map((f) => readFile(f, 'latin1')))),
    ].join('\n');
    for (const secret of [PASSWORD, COOKIE, 'QUERY_SECRET']) {
      expect(everything).not.toContain(secret);
    }
  });

  it('sanitizeMessage redacts secrets and URL queries; stripUrl drops query and fragment', () => {
    expect(
      sanitizeMessage(`net::ERR at http://x.test/a?pw=${PASSWORD} with ${PASSWORD}\ncall log`, [
        PASSWORD,
      ]),
    ).toBe('net::ERR at http://x.test/a with [REDACTED]');
    expect(stripUrl('http://a.test/p?q=1#h')).toBe('http://a.test/p');
  });
});
