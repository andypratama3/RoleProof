import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runDemo } from '../../src/cli/commands/demo.ts';
import { exitCodeForRun } from '../../src/cli/exit-codes.ts';
import { runFileSchema, type RunFile } from '../../src/shared/types.ts';
import { actualMatrix, cellOf, countOutcomes, goldenMatrix } from '../helpers/golden.ts';

describe('Golden matrix - vulnerable KelasKu', () => {
  let dir: string;
  let run: RunFile;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rp-golden-vuln-'));
    ({ run } = await runDemo({ mode: 'vulnerable', runsDir: dir }));
  }, 180_000);
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('is a valid, completed, approved run', () => {
    expect(runFileSchema.parse(run).state).toBe('completed');
    expect(run.policyStatus).toBe('approved');
  });

  it('produces exactly 42 OK / 7 LEAK / 1 BLOCKED / 0 REVIEW with exit 1', () => {
    expect(countOutcomes(run.cells)).toEqual({
      OK: 42,
      LEAK: 7,
      BLOCKED: 1,
      REVIEW: 0,
      NOT_TESTED: 0,
    });
    expect(exitCodeForRun(run)).toBe(1);
  });

  it('matches every cell and reasonCode', () => {
    expect(actualMatrix(run)).toEqual(goldenMatrix('vulnerable'));
  });

  it('B1: siswa_b reads rapor siswa_a (canary in DOM)', () => {
    expect(cellOf(run, 'rapor-siswa-a', 'siswa_b')).toMatchObject({
      outcome: 'LEAK',
      evidenceChannel: 'dom',
    });
  });

  it('B2: gaji page says denied but the API leaks the canary over the network', () => {
    for (const actor of ['siswa_a', 'siswa_b', 'guru']) {
      expect(cellOf(run, 'keuangan-gaji', actor)).toMatchObject({
        outcome: 'LEAK',
        reasonCode: 'CANARY_EXPOSED',
        evidenceChannel: 'network',
        canaryInDom: false,
        canaryInNetwork: true,
        denyTextVisible: true,
      });
    }
  });

  it('B3: hidden admin menu but /admin/users open to every logged-in user', () => {
    for (const actor of ['siswa_a', 'siswa_b', 'guru']) {
      expect(cellOf(run, 'admin-users', actor)).toMatchObject({
        outcome: 'LEAK',
        evidenceChannel: 'dom',
        httpStatus: 200,
      });
    }
  });

  it('B4: guru is blocked from admin-laporan', () => {
    expect(cellOf(run, 'admin-laporan', 'guru')).toMatchObject({
      outcome: 'BLOCKED',
      httpStatus: 403,
    });
  });

  it('stores a hashed screenshot for every tested cell', () => {
    expect(
      run.cells.every((c) => c.screenshot !== null && /^[0-9a-f]{64}$/.test(c.screenshot.sha256)),
    ).toBe(true);
  });
});
