import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveEvidencePath } from '../../src/shared/safe-path.ts';

describe('S07: evidence path traversal', () => {
  let base: string;
  let runDir: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'rp-s07-'));
    runDir = join(base, 'run');
    await mkdir(join(runDir, 'screenshots'), { recursive: true });
    await writeFile(join(runDir, 'screenshots', 'a.png'), 'png');
    await writeFile(join(base, 'secret.txt'), 'secret');
    await symlink(join(base, 'secret.txt'), join(runDir, 'screenshots', 'link.png'));
    await symlink(base, join(runDir, 'escape-dir'));
  });
  afterAll(() => rm(base, { recursive: true, force: true }));

  it('resolves a normal evidence file', async () => {
    await expect(resolveEvidencePath(runDir, 'screenshots/a.png')).resolves.toMatch(
      /screenshots[\\/]a\.png$/,
    );
  });

  it.each([
    '../secret.txt',
    'screenshots/../../secret.txt',
    '/etc/passwd',
    'screenshots/link.png',
    'escape-dir/secret.txt',
    'screenshots/a.png\0.txt',
    '',
    '.',
    'screenshots/missing.png',
  ])('rejects %j', async (path) => {
    await expect(resolveEvidencePath(runDir, path)).rejects.toMatchObject({
      rule: 'PATH_TRAVERSAL',
    });
  });
});
