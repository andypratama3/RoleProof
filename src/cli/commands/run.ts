import { runProject, runsDirFor } from '../../engine/run-project.ts';
import { exitCodeForRun, type ExitCode } from '../exit-codes.ts';
import { createOutput, summarizeRun } from '../output.ts';
import { ValidationError } from '../../shared/errors.ts';
import { askYes } from '../tty.ts';
import { startLive, waitForInterrupt, type LiveSession } from './live.ts';
import { resolve } from 'node:path';

export interface RunCommandOptions {
  cwd?: string;
  config?: string;
  policy?: string;
  live?: boolean;
  open?: boolean;
  from?: string;
  onlyFailed?: boolean;
  json?: boolean;
}

export async function runCommand(options: RunCommandOptions): Promise<ExitCode> {
  const out = createOutput(options.json);
  if (options.onlyFailed && !options.from)
    throw new ValidationError('--only-failed requires --from <run-id>', 'from');
  const root = resolve(options.cwd ?? process.cwd());
  const controller = new AbortController();
  const onSigint = (): void => {
    out.log('Cancelling: closing browser contexts...');
    controller.abort();
  };
  process.once('SIGINT', onSigint);
  let live: LiveSession | undefined;
  try {
    const { run, runDir } = await runProject({
      root,
      ...(options.config && { config: options.config }),
      ...(options.policy && { policy: options.policy }),
      ...(options.onlyFailed && options.from && { onlyFailedFrom: options.from }),
      confirmRemoteDatabase: (vars) =>
        askYes(
          `Target database looks non-local (${vars.join(', ')}). Tests may read real data. Continue?`,
        ),
      signal: controller.signal,
      log: out.log,
      onStart: (started) => {
        if (options.live) {
          live = startLive({
            runsDir: runsDirFor(root),
            out,
            demo: false,
            open: options.open !== false,
            project: {
              root,
              ...(options.config && { config: options.config }),
              ...(options.policy && { policy: options.policy }),
            },
          });
          live.onStart(started);
        }
      },
      onCell: (cell) => live?.onCell(cell),
    });
    live?.end(run);
    const summary = summarizeRun(run, runDir);
    out.result(summary.text, summary.data);
    if (live && !controller.signal.aborted && (await live.ready())) {
      process.off('SIGINT', onSigint);
      await waitForInterrupt(out, 'Live grid');
    }
    return exitCodeForRun(run);
  } finally {
    process.off('SIGINT', onSigint);
    await live?.close();
  }
}
