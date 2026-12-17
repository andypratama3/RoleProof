import { approvePolicy } from '../../config/approval.ts';
import { approvalPathFor, loadProject } from '../../config/loader.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';
import { createOutput } from '../output.ts';

/** F04 / Requirements 1.6-1.7: interactive only; non-TTY throws SecurityError (exit 3). */
export async function approveCommand(options: {
  cwd?: string;
  config?: string;
  policy?: string;
}): Promise<ExitCode> {
  const out = createOutput(false);
  const project = await loadProject({
    ...(options.cwd && { root: options.cwd }),
    ...(options.config && { config: options.config }),
    ...(options.policy && { policy: options.policy }),
  });
  for (const warning of project.warnings) out.log(`WARN ${warning}`);
  const path = approvalPathFor(project.root);
  const record = await approvePolicy(
    project.policy,
    project.config.actors,
    project.config.target.baseUrl,
    path,
    {
      input: process.stdin,
      output: process.stderr.isTTY ? process.stderr : process.stdout,
    },
  );
  out.result(`Approval saved to ${path} (hash ${record.policyHash.slice(0, 12)}…)`, record);
  return EXIT.OK;
}
