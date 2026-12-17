#!/usr/bin/env node
import { Command } from 'commander';
import { PRODUCT_NAME, TOOL_VERSION } from '../shared/constants.ts';
import { approveCommand } from './commands/approve.ts';
import { cleanCommand } from './commands/clean.ts';
import { compareCommand } from './commands/compare.ts';
import { demoCommand } from './commands/demo.ts';
import { discoverCommand } from './commands/discover.ts';
import { doctorCommand } from './commands/doctor.ts';
import { initCommand } from './commands/init.ts';
import { mcpCommand } from './commands/mcp.ts';
import { replayCommand } from './commands/replay.ts';
import { reportCommand } from './commands/report.ts';
import { runCommand } from './commands/run.ts';
import { skillInstallCommand } from './commands/skill.ts';
import { exitCodeForError, formatError, type ExitCode } from './exit-codes.ts';

/** Every action returns its exit code; errors map to 3 (config/security) or 4 (internal). */
function action<A extends unknown[]>(
  fn: (...args: A) => Promise<ExitCode>,
): (...args: A) => Promise<void> {
  return async (...args) => {
    try {
      process.exitCode = await fn(...args);
    } catch (error) {
      process.stderr.write(`${formatError(error)}\n`);
      process.exitCode = exitCodeForError(error);
    }
  };
}

const program = new Command()
  .name('roleproof')
  .version(TOOL_VERSION)
  .description(`${PRODUCT_NAME}: log in as everyone, prove who can open what (local apps only).`)
  .option('-C, --cwd <dir>', 'project root (default: current directory)')
  .showHelpAfterError();

const cwd = (): { cwd?: string } => {
  const dir = program.opts<{ cwd?: string }>().cwd;
  return dir ? { cwd: dir } : {};
};

program
  .command('demo')
  .description('Run the KelasKu demo (intentionally vulnerable)')
  .option('--fixed', 'run the fixed version')
  .option('--live', 'serve the live grid')
  .option('--no-open', 'with --live: print the grid link instead of opening a browser')
  .option('--json', 'JSON on stdout, logs on stderr')
  .action(
    action((opts: { fixed?: boolean; live?: boolean; open?: boolean; json?: boolean }) =>
      demoCommand({ ...cwd(), ...opts }),
    ),
  );

program
  .command('run')
  .description('Run the approved policy against the local target')
  .option('--config <file>', 'config file (default roleproof.config.yaml)')
  .option('--policy <file>', 'policy file (default roleproof.policy.yaml)')
  .option('--live', 'serve the live grid (with the policy editor)')
  .option('--no-open', 'with --live: print the grid link instead of opening a browser')
  .option('--from <run-id>', 'previous run for --only-failed')
  .option('--only-failed', 're-test LEAK, BLOCKED and REVIEW cells of --from')
  .option('--json', 'JSON on stdout, logs on stderr')
  .action(action((opts: Parameters<typeof runCommand>[0]) => runCommand({ ...cwd(), ...opts })));

program
  .command('report')
  .description('Create DOCX (ID + EN), HTML and fix-prompt.md from a run')
  .argument('[run-id]', 'run id (default: latest)')
  .option('--out <dir>', 'output directory (default: <run>/report)')
  .option('--json', 'JSON on stdout, logs on stderr')
  .action(
    action((runId: string | undefined, opts: { out?: string; json?: boolean }) =>
      reportCommand(runId, { ...cwd(), ...opts }),
    ),
  );

program
  .command('replay')
  .description(
    'Replay a saved run in the grid UI (labelled REPLAY); includes policy editor and compare',
  )
  .argument('[run-id]', 'run id (default: latest)')
  .option('--no-open', 'print the link instead of opening a browser')
  .action(
    action((runId: string | undefined, opts: { open?: boolean }) =>
      replayCommand(runId, { ...cwd(), ...opts }),
    ),
  );

program
  .command('approve')
  .description('Approve the policy in an interactive terminal')
  .option('--config <file>', 'config file')
  .option('--policy <file>', 'policy file')
  .action(
    action((opts: { config?: string; policy?: string }) => approveCommand({ ...cwd(), ...opts })),
  );

program
  .command('doctor')
  .description('Check environment, config, target and login form')
  .option('--json', 'JSON on stdout, logs on stderr')
  .action(action((opts: { json?: boolean }) => doctorCommand({ ...cwd(), ...opts })));

program
  .command('init')
  .description('Create roleproof.config.yaml, roleproof.policy.yaml and .env.roleproof')
  .option('--force', 'overwrite existing files')
  .option('--json', 'JSON on stdout, logs on stderr')
  .action(
    action((opts: { force?: boolean; json?: boolean }) => initCommand({ ...cwd(), ...opts })),
  );

program
  .command('discover')
  .description('Find candidate routes from the project itself (auto, or name the stack)')
  .option(
    '--stack <stack>',
    'auto | laravel | nextjs | node | openapi | manual (default: auto)',
    'auto',
  )
  .option('--file <routes.yaml>', 'route list for --stack manual')
  .option('--write', 'merge into roleproof.policy.yaml (voids approval)')
  .option('--json', 'JSON on stdout, logs on stderr')
  .action(
    action((opts: { stack?: string; file?: string; write?: boolean; json?: boolean }) =>
      discoverCommand({ ...cwd(), ...opts }),
    ),
  );

program
  .command('compare')
  .description('Compare two runs: fixed, regressed, unchanged, new, removed')
  .argument('<old-run-id>')
  .argument('<new-run-id>')
  .option('--json', 'JSON on stdout, logs on stderr')
  .action(
    action((oldId: string, newId: string, opts: { json?: boolean }) =>
      compareCommand(oldId, newId, { ...cwd(), ...opts }),
    ),
  );

program
  .command('clean')
  .description('Preview or delete old runs in .roleproof/runs')
  .option('--keep <n>', 'keep the newest n runs', '0')
  .option('--yes', 'actually delete')
  .option('--json', 'JSON on stdout, logs on stderr')
  .action(
    action((opts: { keep?: string; yes?: boolean; json?: boolean }) =>
      cleanCommand({ ...cwd(), ...opts }),
    ),
  );

program
  .command('mcp')
  .description('Start the MCP server on stdio')
  .action(action(() => mcpCommand(cwd())));

program
  .command('skill-install')
  .description('Copy the agent skill (default .agents/skills/roleproof/SKILL.md for OpenCode/OMP)')
  .argument('[dest]', 'destination file')
  .option('--force', 'replace an existing file')
  .action(
    action((dest: string | undefined, opts: { force?: boolean }) =>
      skillInstallCommand(dest, { ...cwd(), ...opts }),
    ),
  );

await program.parseAsync();
