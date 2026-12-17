import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkDatabaseEnv } from '../../src/config/database.ts';
import { loadEnv, parseDotenv } from '../../src/config/env.ts';
import { validateProject } from '../../src/config/validator.ts';
import { EXIT, exitCodeForError, formatError, mostSevere } from '../../src/cli/exit-codes.ts';
import {
  ApprovalDeclinedError,
  ConfigError,
  SecurityError,
  ValidationError,
} from '../../src/shared/errors.ts';
import { fixtureConfig, fixtureRoute, policyOf } from '../helpers/fixture.ts';

describe('.env.roleproof', () => {
  it('parses comments, quotes and export', () => {
    expect(
      parseDotenv('# c\nA=1\nexport B="two words"\nC=\'x#y\'\nD=v # trailing\nbad line\n'),
    ).toEqual({
      A: '1',
      B: 'two words',
      C: 'x#y',
      D: 'v',
    });
  });

  it('process env wins over the file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rp-env-'));
    await writeFile(join(dir, '.env.roleproof'), 'RP_A=file\nRP_B=file\n');
    expect(await loadEnv(dir, { RP_A: 'process' })).toMatchObject({
      RP_A: 'process',
      RP_B: 'file',
    });
    await rm(dir, { recursive: true });
  });
});

describe('database env check', () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rp-db-'));
    await writeFile(
      join(dir, '.env'),
      'DATABASE_URL=postgres://u:SECRETPW@db.prod.example.com:5432/app\nDB_HOST=127.0.0.1\nREDIS_URL=redis://localhost:6379\nMYSQL_HOST=10.0.0.5\n',
    );
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('flags non-loopback hosts and never returns values', async () => {
    const checks = await checkDatabaseEnv(dir);
    expect(checks).toEqual([
      { variable: 'DATABASE_URL', status: 'remote' },
      { variable: 'REDIS_URL', status: 'loopback' },
      { variable: 'DB_HOST', status: 'loopback' },
      { variable: 'MYSQL_HOST', status: 'remote' },
    ]);
    expect(JSON.stringify(checks)).not.toContain('SECRETPW');
  });
});

describe('validateProject', () => {
  const config = fixtureConfig('http://127.0.0.1:3000');

  it('warns on a missing expectation (cell becomes NOT_TESTED)', () => {
    expect(validateProject(config, policyOf(fixtureRoute('a', '/a', 'A', {}))).warnings).toEqual([
      'Route a has no expectation for user: NOT_TESTED',
    ]);
  });

  it('rejects unknown actors, foreign owners and paths leaving the origin', () => {
    expect(() =>
      validateProject(config, policyOf(fixtureRoute('a', '/a', 'A', { usr: 'allow' }))),
    ).toThrow(ValidationError);
    expect(() =>
      validateProject(config, policyOf({ ...fixtureRoute('a', '/a', 'A'), owner: 'ghost' })),
    ).toThrow(ValidationError);
    expect(() =>
      validateProject(config, policyOf(fixtureRoute('a', '//evil.example/x', 'A'))),
    ).toThrow(/leaves the target origin/);
  });
});

describe('exit codes for errors', () => {
  it('maps error classes (Req 11.4-11.10)', () => {
    expect(exitCodeForError(new ValidationError('x'))).toBe(EXIT.CONFIG_OR_SECURITY);
    expect(exitCodeForError(new SecurityError('x', 'TARGET_NOT_LOOPBACK'))).toBe(
      EXIT.CONFIG_OR_SECURITY,
    );
    expect(exitCodeForError(new ConfigError('x'))).toBe(EXIT.CONFIG_OR_SECURITY);
    expect(exitCodeForError(new ApprovalDeclinedError())).toBe(EXIT.REVIEW);
    expect(exitCodeForError(new TypeError('bug'))).toBe(EXIT.INTERNAL);
  });

  it('names field/value, rule/target and file', () => {
    expect(formatError(new ValidationError('bad', 'target.baseUrl', 'http://x'))).toContain(
      'field: target.baseUrl, value: "http://x"',
    );
    expect(
      formatError(new SecurityError('no', 'TARGET_NOT_LOOPBACK', 'https://example.com')),
    ).toContain('TARGET_NOT_LOOPBACK blocked https://example.com');
    expect(formatError(new ConfigError('bad', 'roleproof.config.yaml'))).toContain(
      'in roleproof.config.yaml',
    );
  });

  it('mostSevere follows 4 > 3 > 1 > 2 > 0', () => {
    expect(mostSevere(0, 2, 1)).toBe(1);
    expect(mostSevere(2, 3, 1)).toBe(3);
    expect(mostSevere(4, 3)).toBe(4);
    expect(mostSevere(0, 2)).toBe(2);
    expect(mostSevere()).toBe(0);
  });
});
