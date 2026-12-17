import { resolve } from 'node:path';
import { exportReports } from '../../report/index.ts';
import { latestRunId, loadRun, RUNS_DIR } from '../../shared/run-store.ts';
import { ValidationError } from '../../shared/errors.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';
import { createOutput } from '../output.ts';

/** F03: DOCX (ID + EN), HTML and fix-prompt.md from run.json only; never touches the target. */
export async function reportCommand(
  runIdArg: string | undefined,
  options: { cwd?: string; out?: string; json?: boolean },
): Promise<ExitCode> {
  const out = createOutput(options.json);
  const runsDir = resolve(options.cwd ?? process.cwd(), RUNS_DIR);
  const runId = runIdArg ?? (await latestRunId(runsDir));
  if (!runId)
    throw new ValidationError(
      'No run found; run `roleproof run` or `roleproof demo` first',
      'run-id',
    );
  const { run, runDir } = await loadRun(runsDir, runId);
  const files = await exportReports(
    runDir,
    options.out && resolve(options.cwd ?? process.cwd(), options.out),
  );
  out.result(
    [
      `Reports for ${runId}${run.policyStatus === 'preliminary' ? ' [PRELIMINARY]' : ''}:`,
      ...Object.values(files).map((f) => `  ${f}`),
    ].join('\n'),
    { runId, policyStatus: run.policyStatus, files },
  );
  return EXIT.OK;
}
