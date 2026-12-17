import { loadApproval } from '../config/approval.ts';
import { checkDatabaseEnv } from '../config/database.ts';
import { approvalPathFor, loadProject, type Project, type ProjectPaths } from '../config/loader.ts';
import { SecurityError } from '../shared/errors.ts';
import { loadRun } from '../shared/run-store.ts';
import { cellKey, type RunCell, type RunFile } from '../shared/types.ts';
import { runTests, type RunResult } from './runner.ts';
import { join } from 'node:path';

export interface RunProjectOptions extends ProjectPaths {
  /** Re-test LEAK/BLOCKED/REVIEW cells of this run only (F27, Req 12.10-12.11). */
  onlyFailedFrom?: string;
  /**
   * Asked when the target's database looks remote (Req 3.7). Absent or non-interactive callers
   * must leave it undefined: the run is then refused with exit 3 (Req 3.8).
   */
  confirmRemoteDatabase?: (variables: string[]) => Promise<boolean>;
  signal?: AbortSignal;
  log?: (message: string) => void;
  onCell?: (cell: RunCell) => void;
  onStart?: (run: RunFile, runDir: string) => void;
}

export function runsDirFor(root: string): string {
  return join(root, '.roleproof', 'runs');
}

/** The one entry point used by CLI `run` and MCP `roleproof_run`. */
export async function runProject(
  options: RunProjectOptions,
): Promise<RunResult & { project: Project }> {
  const project = await loadProject(options);
  for (const warning of project.warnings) options.log?.(`WARN ${warning}`);

  const remote = (await checkDatabaseEnv(project.root)).filter((c) => c.status === 'remote');
  if (remote.length > 0) {
    const names = remote.map((c) => c.variable);
    const ok = options.confirmRemoteDatabase ? await options.confirmRemoteDatabase(names) : false;
    if (!ok) {
      throw new SecurityError(
        `Target database is not loopback (${names.join(', ')}); confirmation required in an interactive terminal`,
        'NON_INTERACTIVE',
      );
    }
  }

  const runsDir = runsDirFor(project.root);
  let only: { keys: Set<string>; previous: RunFile; previousDir: string } | undefined;
  if (options.onlyFailedFrom) {
    const { run: previous, runDir: previousDir } = await loadRun(runsDir, options.onlyFailedFrom);
    const keys = new Set(
      previous.cells
        .filter((c) => c.outcome === 'LEAK' || c.outcome === 'BLOCKED' || c.outcome === 'REVIEW')
        .map((c) => cellKey(c.routeId, c.actorId)),
    );
    only = { keys, previous, previousDir };
  }

  const result = await runTests({
    config: project.config,
    policy: project.policy,
    approval: await loadApproval(approvalPathFor(project.root)),
    env: project.env,
    runsDir,
    cwd: project.root,
    ...(only && { only }),
    ...(options.signal && { signal: options.signal }),
    ...(options.log && { log: options.log }),
    ...(options.onCell && { onCell: options.onCell }),
    ...(options.onStart && { onStart: options.onStart }),
  });
  return { ...result, project };
}
