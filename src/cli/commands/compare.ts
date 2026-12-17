import { resolve } from 'node:path';
import { compareRuns, formatCompare } from '../../engine/compare.ts';
import { loadRun, RUNS_DIR } from '../../shared/run-store.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';
import { createOutput } from '../output.ts';

/** F08: fixed / regressed / unchanged / new / removed between two runs. Exit 1 on regressions. */
export async function compareCommand(
  oldId: string,
  newId: string,
  options: { cwd?: string; json?: boolean },
): Promise<ExitCode> {
  const out = createOutput(options.json);
  const runsDir = resolve(options.cwd ?? process.cwd(), RUNS_DIR);
  const [base, head] = await Promise.all([loadRun(runsDir, oldId), loadRun(runsDir, newId)]);
  const result = compareRuns(base.run, head.run);
  out.result(formatCompare(result), result);
  return result.counts.regressed > 0 ? EXIT.FINDINGS : EXIT.OK;
}
