import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runDemo } from '../../src/cli/commands/demo.ts';
import { exitCodeForRun } from '../../src/cli/exit-codes.ts';
import { runFileSchema, type RunFile } from '../../src/shared/types.ts';
import { actualMatrix, countOutcomes, goldenMatrix } from '../helpers/golden.ts';

describe('Golden matrix - fixed KelasKu', () => {
  let dir: string;
  let run: RunFile;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rp-golden-fixed-'));
    ({ run } = await runDemo({ mode: 'fixed', runsDir: dir }));
  }, 180_000);
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('is a valid, completed, approved run', () => {
    expect(runFileSchema.parse(run).state).toBe('completed');
    expect(run.policyStatus).toBe('approved');
  });

  it('produces exactly 50 OK / 0 LEAK / 0 BLOCKED / 0 REVIEW with exit 0', () => {
    expect(countOutcomes(run.cells)).toEqual({
      OK: 50,
      LEAK: 0,
      BLOCKED: 0,
      REVIEW: 0,
      NOT_TESTED: 0,
    });
    expect(exitCodeForRun(run)).toBe(0);
  });

  it('matches every cell and reasonCode', () => {
    expect(actualMatrix(run)).toEqual(goldenMatrix('fixed'));
  });
});
