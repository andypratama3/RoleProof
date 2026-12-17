import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ValidationError } from '../../shared/errors.ts';
import { listRunIds, runDirOf, RUNS_DIR } from '../../shared/run-store.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';
import { createOutput } from '../output.ts';

/** F09 / Req 1.13-1.14: preview by default; deletes only inside `.roleproof/runs` with --yes. */
export async function cleanCommand(options: {
  cwd?: string;
  keep?: string;
  yes?: boolean;
  json?: boolean;
}): Promise<ExitCode> {
  const out = createOutput(options.json);
  const runsDir = resolve(options.cwd ?? process.cwd(), RUNS_DIR);
  if (options.keep !== undefined && !/^\d+$/.test(options.keep)) {
    throw new ValidationError(`Invalid --keep value: ${options.keep}`, 'keep', options.keep);
  }
  const keep = Number(options.keep ?? 0);
  const ids = await listRunIds(runsDir);
  const targets = ids.slice(0, Math.max(0, ids.length - keep)).map((id) => runDirOf(runsDir, id));
  if (!options.yes) {
    out.result(
      targets.length === 0
        ? 'Nothing to delete.'
        : [
            `Would delete ${targets.length} run(s):`,
            ...targets.map((t) => `  ${t}`),
            'Re-run with --yes to delete.',
          ].join('\n'),
      { deleted: false, targets },
    );
    return EXIT.OK;
  }
  for (const target of targets) await rm(target, { recursive: true, force: true });
  out.result(`Deleted ${targets.length} run(s) from ${runsDir}.`, { deleted: true, targets });
  return EXIT.OK;
}
