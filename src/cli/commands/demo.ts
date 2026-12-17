import { USERS } from '../../../demo/kelaskusrc/data.ts';
import { startDemoServer, type DemoMode } from '../../../demo/kelaskusrc/server.ts';
import { loadApproval } from '../../config/approval.ts';
import { loadConfigFile, loadPolicyFile } from '../../config/loader.ts';
import type { Config } from '../../config/schema.ts';
import { runTests, type RunResult } from '../../engine/runner.ts';
import type { RunCell, RunFile } from '../../shared/types.ts';
import { RUNS_DIR } from '../../shared/run-store.ts';
import { exitCodeForRun, type ExitCode } from '../exit-codes.ts';
import { createOutput, summarizeRun } from '../output.ts';
import { startLive, waitForInterrupt, type LiveSession } from './live.ts';
import { join, resolve } from 'node:path';
import { packageRoot } from '../../shared/package-root.ts';

export const DEMO_PORTS: Record<DemoMode, number> = { vulnerable: 4310, fixed: 4311 };

/** Resolved from the package root so it works from sources and from the compiled `dist/`. */
const fixture = (name: string): string => join(packageRoot(), 'demo', 'fixtures', name);

/** Demo-only credential map, never written to disk by RoleProof. */
function demoEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const user of USERS) {
    const prefix = `RP_${user.username.toUpperCase()}`;
    env[`${prefix}_USER`] = user.username;
    env[`${prefix}_PASS`] = user.password;
  }
  return env;
}

export async function loadDemoConfig(mode: DemoMode): Promise<Config> {
  const config = await loadConfigFile(fixture('roleproof.config.yaml'));
  return {
    ...config,
    target: { ...config.target, baseUrl: `http://127.0.0.1:${DEMO_PORTS[mode]}` },
  };
}

/** A run produced by `roleproof demo` (KelasKu fixtures on a demo port): its UI shows the DEMO label. */
export async function isDemoRun(run: Pick<RunFile, 'product' | 'targetOrigin'>): Promise<boolean> {
  const { product } = await loadConfigFile(fixture('roleproof.config.yaml'));
  return (
    run.product === product &&
    Object.values(DEMO_PORTS).some((port) => run.targetOrigin === `http://127.0.0.1:${port}`)
  );
}

export interface DemoOptions {
  mode: DemoMode;
  runsDir: string;
  signal?: AbortSignal;
  log?: (message: string) => void;
  onCell?: (cell: RunCell) => void;
  onStart?: (run: RunFile, runDir: string) => void;
}

/** F01: start KelasKu, run the pre-approved demo policy against it, stop the server. */
export async function runDemo(options: DemoOptions): Promise<RunResult> {
  const config = await loadDemoConfig(options.mode);
  const policy = await loadPolicyFile(fixture('roleproof.policy.yaml'));
  const approval = await loadApproval(fixture(`approval.${options.mode}.json`));
  const server = await startDemoServer({ mode: options.mode, port: DEMO_PORTS[options.mode] });
  try {
    return await runTests({
      config,
      policy,
      approval,
      env: demoEnv(),
      runsDir: options.runsDir,
      ...(options.signal && { signal: options.signal }),
      ...(options.log && { log: options.log }),
      ...(options.onCell && { onCell: options.onCell }),
      ...(options.onStart && { onStart: options.onStart }),
    });
  } finally {
    await server.close();
  }
}

export interface DemoCommandOptions {
  cwd?: string;
  fixed?: boolean;
  live?: boolean;
  open?: boolean;
  json?: boolean;
}

/** F01: `roleproof demo [--fixed] [--live]`. */
export async function demoCommand(options: DemoCommandOptions): Promise<ExitCode> {
  const out = createOutput(options.json);
  const mode: DemoMode = options.fixed ? 'fixed' : 'vulnerable';
  const runsDir = resolve(options.cwd ?? process.cwd(), RUNS_DIR);
  const controller = new AbortController();
  const onSigint = (): void => controller.abort();
  process.once('SIGINT', onSigint);
  let live: LiveSession | undefined;
  try {
    out.log(
      `Starting KelasKu (${mode}) on http://127.0.0.1:${DEMO_PORTS[mode]} — DEMO: celah dibuat sengaja`,
    );
    const { run, runDir } = await runDemo({
      mode,
      runsDir,
      signal: controller.signal,
      log: out.log,
      onStart: (started) => {
        if (!options.live) return;
        live = startLive({ runsDir, out, demo: true, open: options.open !== false });
        live.onStart(started);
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
