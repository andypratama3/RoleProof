import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { CONFIG_FILE, POLICY_FILE } from '../../config/loader.ts';
import { ValidationError } from '../../shared/errors.ts';
import { latestRunId, loadRun, RUNS_DIR } from '../../shared/run-store.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';
import { createOutput } from '../output.ts';
import { isDemoRun } from './demo.ts';
import { serveUi, waitForInterrupt } from './live.ts';

/**
 * F44: replays a saved run.json in the grid UI; the REPLAY label is always visible. When the project
 * has a config and policy, the policy editor and compare screens are available too.
 */
export async function replayCommand(
  runIdArg: string | undefined,
  options: { cwd?: string; open?: boolean },
): Promise<ExitCode> {
  const out = createOutput();
  const root = resolve(options.cwd ?? process.cwd());
  const runsDir = resolve(root, RUNS_DIR);
  const runId = runIdArg ?? (await latestRunId(runsDir));
  if (!runId)
    throw new ValidationError(
      'No run found; run `roleproof run` or `roleproof demo` first',
      'run-id',
    );
  const { run } = await loadRun(runsDir, runId);
  const editable = existsSync(resolve(root, CONFIG_FILE)) && existsSync(resolve(root, POLICY_FILE));
  const server = await serveUi(
    {
      mode: 'replay',
      demo: await isDemoRun(run),
      runsDir,
      replayRun: run,
      ...(editable && { project: { root } }),
    },
    out,
    options.open !== false,
  );
  if (!server) return EXIT.INTERNAL;
  try {
    await waitForInterrupt(out, 'Replay');
  } finally {
    await server.close();
  }
  return EXIT.OK;
}
