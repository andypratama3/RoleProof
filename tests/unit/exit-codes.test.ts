import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { exitCodeForRun } from '../../src/cli/exit-codes.ts';
import { TOOL_VERSION } from '../../src/shared/constants.ts';
import type { Outcome, RunFile } from '../../src/shared/types.ts';

const run = (
  outcomes: Outcome[],
  extra: Partial<Pick<RunFile, 'state' | 'policyStatus'>> = {},
) => ({
  state: 'completed' as const,
  policyStatus: 'approved' as const,
  cells: outcomes.map((outcome) => ({ outcome })) as RunFile['cells'],
  ...extra,
});

describe('exitCodeForRun', () => {
  it.each([
    ['all OK, approved', run(['OK', 'OK']), 0],
    ['LEAK, approved', run(['OK', 'LEAK']), 1],
    ['BLOCKED + REVIEW, approved (1 beats 2)', run(['BLOCKED', 'REVIEW']), 1],
    ['REVIEW', run(['OK', 'REVIEW']), 2],
    ['NOT_TESTED', run(['NOT_TESTED']), 2],
    ['all OK but preliminary', run(['OK'], { policyStatus: 'preliminary' }), 2],
    ['LEAK but preliminary', run(['LEAK'], { policyStatus: 'preliminary' }), 2],
    ['cancelled', run(['OK'], { state: 'cancelled' }), 2],
    ['failed run is internal error', run(['OK'], { state: 'failed' }), 4],
  ])('%s -> %i', (_label, input, code) => {
    expect(exitCodeForRun(input)).toBe(code);
  });
});

describe('TOOL_VERSION', () => {
  it('matches package.json', async () => {
    expect(JSON.parse(await readFile('package.json', 'utf8')).version).toBe(TOOL_VERSION);
  });
});
