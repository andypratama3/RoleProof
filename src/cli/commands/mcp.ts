import { resolve } from 'node:path';
import { startMcpServer } from '../../mcp/server.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';

/** F10: MCP over stdio. stdout belongs to the protocol; everything else goes to stderr. */
export async function mcpCommand(options: { cwd?: string }): Promise<ExitCode> {
  await startMcpServer({ projectRoot: resolve(options.cwd ?? process.cwd()) });
  return EXIT.OK;
}
