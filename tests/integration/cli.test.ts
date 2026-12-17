import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const exec = promisify(execFile);
const CLI = join(process.cwd(), 'src/cli/index.ts');

async function cli(
  cwd: string,
  ...args: string[]
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await exec(process.execPath, [CLI, '-C', cwd, ...args], {
      timeout: 60_000,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const e = error as { code: number; stdout: string; stderr: string };
    return { code: e.code, stdout: e.stdout, stderr: e.stderr };
  }
}

describe('roleproof CLI', () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rp-cli-'));
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('init creates templates, .env.roleproof 0600 and .gitignore entries', async () => {
    await writeFile(join(dir, '.gitignore'), 'node_modules/');
    const r = await cli(dir, 'init');
    expect(r.code).toBe(0);
    expect(await readFile(join(dir, '.gitignore'), 'utf8')).toBe(
      'node_modules/\n.env.roleproof\n.roleproof/\n',
    );
    expect((await stat(join(dir, '.env.roleproof'))).mode & 0o777).toBe(0o600);
  });

  it('init creates a project root that does not exist yet', async () => {
    const fresh = join(dir, 'nested', 'project');
    expect((await cli(fresh, 'init')).code).toBe(0);
    expect(await readFile(join(fresh, 'roleproof.policy.yaml'), 'utf8')).toContain('version: 1');
  });

  it('init refuses to overwrite without --force (exit 3)', async () => {
    await writeFile(join(dir, 'roleproof.policy.yaml'), '# mine\n');
    const r = await cli(dir, 'init');
    expect(r.code).toBe(3);
    expect(r.stderr).toContain('--force');
    expect(await readFile(join(dir, 'roleproof.policy.yaml'), 'utf8')).toBe('# mine\n');
    if (process.platform !== 'win32') {
      await chmod(join(dir, '.env.roleproof'), 0o644);
      expect((await cli(dir, 'init', '--force')).code).toBe(0);
      expect((await stat(join(dir, '.env.roleproof'))).mode & 0o777).toBe(0o600);
    }
  });

  it('discover --write refuses to overwrite an unreadable policy (exit 3)', async () => {
    const policyPath = join(dir, 'roleproof.policy.yaml');
    const original = await readFile(policyPath, 'utf8');
    await writeFile(join(dir, 'routes.yaml'), '- path: /dashboard\n');
    await writeFile(policyPath, 'routes: [\n');
    try {
      const r = await cli(dir, 'discover', '--stack', 'manual', '--file', 'routes.yaml', '--write');
      expect(r.code).toBe(3);
      expect(await readFile(policyPath, 'utf8')).toBe('routes: [\n');
    } finally {
      await writeFile(policyPath, original);
    }
  });

  it('names an unknown run id instead of crashing (exit 3)', async () => {
    const r = await cli(dir, 'report', '2026-01-01T00-00-00-000Z-missing');
    expect(r.code).toBe(3);
    expect(r.stderr).toContain('Run not found');
  });

  it('rejects a non-numeric --keep before deleting anything (exit 3)', async () => {
    const run = join(dir, '.roleproof', 'runs', '2026-01-03T00-00-00-000Z-cccccc');
    await mkdir(run, { recursive: true });
    const r = await cli(dir, 'clean', '--keep', 'abc', '--yes');
    expect(r.code).toBe(3);
    expect(r.stderr).toContain('--keep');
    await expect(stat(run)).resolves.toBeTruthy();
    await rm(run, { recursive: true, force: true });
  });

  it('approve without a TTY exits 3', async () => {
    const r = await cli(dir, 'approve');
    expect(r.code).toBe(3);
    expect(r.stderr).toContain('NON_INTERACTIVE');
  });

  it('run against a non-loopback target exits 3 and names the problem', async () => {
    const config = await readFile(join(dir, 'roleproof.config.yaml'), 'utf8');
    await writeFile(
      join(dir, 'roleproof.config.yaml'),
      config.replace('http://localhost:3000', 'https://example.com'),
    );
    const r = await cli(dir, 'run', '--json');
    expect(r.code).toBe(3);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('target.baseUrl');
    await writeFile(join(dir, 'roleproof.config.yaml'), config);
  });

  it('doctor --json prints valid JSON only on stdout', async () => {
    const r = await cli(dir, 'doctor', '--json');
    const parsed = JSON.parse(r.stdout) as { checks: { name: string; status: string }[] };
    expect(parsed.checks.find((c) => c.name === 'config')?.status).toBe('PASS');
    expect(parsed.checks.find((c) => c.name === 'target')?.status).toBe('FAIL');
    expect(r.code).toBe(3);
  });

  it('clean previews by default and deletes only with --yes', async () => {
    for (const id of ['2026-01-01T00-00-00-000Z-aaaaaa', '2026-01-02T00-00-00-000Z-bbbbbb']) {
      await mkdir(join(dir, '.roleproof', 'runs', id), { recursive: true });
    }
    const preview = JSON.parse((await cli(dir, 'clean', '--keep', '1', '--json')).stdout) as {
      deleted: boolean;
      targets: string[];
    };
    expect(preview.deleted).toBe(false);
    expect(preview.targets).toHaveLength(1);
    expect((await stat(preview.targets[0] ?? '')).isDirectory()).toBe(true);
    expect((await cli(dir, 'clean', '--keep', '1', '--yes')).code).toBe(0);
    await expect(stat(preview.targets[0] ?? '')).rejects.toThrow();
    await expect(
      stat(join(dir, '.roleproof', 'runs', '2026-01-02T00-00-00-000Z-bbbbbb')),
    ).resolves.toBeTruthy();
  });

  it('unknown command exits non-zero with help', async () => {
    const r = await cli(dir, 'nope');
    expect(r.code).not.toBe(0);
  });
});
