import { execFile } from 'node:child_process';
import type { ProjectPaths } from '../../config/loader.ts';
import { formatError } from '../exit-codes.ts';
import { RunHub } from '../../server/hub.ts';
import { startUiServer, type StartUiServerOptions, type UiServer } from '../../server/index.ts';
import type { RunCell, RunFile } from '../../shared/types.ts';
import type { Output } from '../output.ts';

export interface LiveSession {
  onStart(run: RunFile): void;
  onCell(cell: RunCell): void;
  end(run: RunFile): void;
  /** Resolves true once the UI server is listening, false when it failed to start. */
  ready(): Promise<boolean>;
  close(): Promise<void>;
}

export interface LiveOptions {
  runsDir: string;
  out: Output;
  demo: boolean;
  /** Open the system browser (default true; `--no-open` for headless use). */
  open: boolean;
  /** Enables the policy editor; omitted for the demo. */
  project?: ProjectPaths & { root: string };
}

function openInBrowser(url: string): void {
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url.replaceAll('&', '^&')]]
        : ['xdg-open', [url]];
  execFile(cmd, args, () => {});
}

/** Starts the UI server, prints its one-time link and optionally opens it. Errors are logged, not thrown. */
export async function serveUi(
  options: StartUiServerOptions,
  out: Output,
  open: boolean,
): Promise<UiServer | undefined> {
  try {
    const server = await startUiServer(options);
    out.log(`${options.mode === 'replay' ? 'Replay' : 'Live grid'}: ${server.url}`);
    if (open) openInBrowser(server.url);
    return server;
  } catch (error) {
    out.log(`UI not started: ${formatError(error)}`);
    return undefined;
  }
}

/**
 * Requirement 1.4 / F40: `--live` serves the grid on 127.0.0.1. The hub keeps the current grid, so
 * cells finished before the browser connects are not lost.
 */
export function startLive(options: LiveOptions): LiveSession {
  const hub = new RunHub();
  let server: Promise<UiServer | undefined> | undefined;
  let runId = '';
  return {
    onStart(run) {
      runId = run.runId;
      hub.publish({ type: 'start', run });
      server ??= serveUi(
        {
          mode: 'live',
          demo: options.demo,
          runsDir: options.runsDir,
          hub,
          ...(options.project && { project: options.project }),
        },
        options.out,
        options.open,
      );
    },
    onCell(cell) {
      hub.publish({ type: 'cell', runId, cell });
    },
    end(run) {
      hub.publish({ type: 'end', run });
    },
    async ready() {
      return (await server) !== undefined;
    },
    async close() {
      await (await server)?.close();
    },
  };
}

/** Keeps the process alive until Ctrl+C. */
export async function waitForInterrupt(out: Output, what: string): Promise<void> {
  out.log(`${what} stays open. Press Ctrl+C to exit.`);
  const stop = Promise.withResolvers<undefined>();
  process.once('SIGINT', () => stop.resolve(undefined));
  await stop.promise;
}
