import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { formatError } from '../cli/exit-codes.ts';
import { TOOL_VERSION } from '../shared/constants.ts';
import { APPROVAL_NOTE, createTools, type RoleProofTools } from './tools.ts';

type Result = { content: { type: 'text'; text: string }[]; isError?: boolean };

async function reply(work: () => Promise<unknown>): Promise<Result> {
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await work(), null, 2) }] };
  } catch (error) {
    return { content: [{ type: 'text', text: formatError(error) }], isError: true };
  }
}

const runId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/);

/** Registers the 7 RoleProof tools. There is deliberately no approve tool (Req 9.11). */
export function buildMcpServer(tools: RoleProofTools): McpServer {
  const server = new McpServer(
    { name: 'roleproof', version: TOOL_VERSION },
    { capabilities: { tools: {} } },
  );
  server.registerTool(
    'roleproof_status',
    {
      description: `Config, policy approval status, actors, routes and latest run. ${APPROVAL_NOTE}`,
      annotations: { readOnlyHint: true },
    },
    () => reply(() => tools.status()),
  );
  server.registerTool(
    'roleproof_discover',
    {
      description:
        'Find candidate routes from the project itself: stack=auto detects Next.js, Laravel, Node routers (Express, Hono, Fastify, Koa, NestJS) or an OpenAPI/Swagger document; node and openapi parse source/spec only. stack=laravel runs `php artisan route:list` which boots the app: ask the user first and pass allowArtisan=true only after they agree. stack=manual reads the YAML file you pass.',
      inputSchema: z.object({
        stack: z.enum(['auto', 'laravel', 'nextjs', 'node', 'openapi', 'manual']),
        file: z.string().optional().describe('YAML route list, required for stack=manual'),
        allowArtisan: z.boolean().optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    (args) => reply(() => tools.discover(args)),
  );
  server.registerTool(
    'roleproof_write_draft',
    {
      description: `Validate and save roleproof.policy.yaml. This voids any approval. ${APPROVAL_NOTE}`,
      inputSchema: z.object({ policyYaml: z.string().min(1) }),
      annotations: { destructiveHint: true },
    },
    (args) => reply(() => tools.writeDraft(args)),
  );
  server.registerTool(
    'roleproof_run',
    {
      description:
        'Start a run against the local (loopback-only) target. Returns the runId immediately; poll roleproof_get_run. Unapproved policies give PRELIMINARY results.',
      inputSchema: z.object({
        onlyFailedFrom: runId.optional().describe('re-test LEAK/BLOCKED/REVIEW cells of this run'),
      }),
    },
    (args) => reply(() => tools.run(args)),
  );
  server.registerTool(
    'roleproof_get_run',
    {
      description:
        'Progress or results of a run (default latest). Contains ids, paths, statuses and reason codes only.',
      inputSchema: z.object({ runId: runId.optional(), includeCells: z.boolean().optional() }),
      annotations: { readOnlyHint: true },
    },
    (args) => reply(() => tools.getRun(args)),
  );
  server.registerTool(
    'roleproof_export_report',
    {
      description: 'Write DOCX (ID + EN), HTML and fix-prompt.md for a run (default latest).',
      inputSchema: z.object({ runId: runId.optional() }),
    },
    (args) => reply(() => tools.exportReport(args)),
  );
  server.registerTool(
    'roleproof_compare',
    {
      description: 'Compare two runs: fixed, regressed, unchanged, changed, new, removed.',
      inputSchema: z.object({ baseRunId: runId, headRunId: runId }),
      annotations: { readOnlyHint: true },
    },
    (args) => reply(() => tools.compare(args)),
  );
  return server;
}

/** Requirement 9.14: stdout carries protocol frames only; all logs go to stderr. */
export async function startMcpServer(options: { projectRoot: string }): Promise<void> {
  const log = (message: string): void => void process.stderr.write(`[roleproof] ${message}\n`);
  const tools = createTools(options.projectRoot, log);
  const handle = serveStdio(() => buildMcpServer(tools));
  const closed = Promise.withResolvers<undefined>();
  process.stdin.once('end', () => closed.resolve(undefined));
  process.once('SIGINT', () => closed.resolve(undefined));
  await closed.promise;
  await tools.cancelAll();
  await handle.close();
}
