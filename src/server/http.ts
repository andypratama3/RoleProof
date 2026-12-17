import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { streamSSE } from 'hono/streaming';
import { z, ZodError } from 'zod';
import { computePolicyHash, loadApproval, policyStatusFor } from '../config/approval.ts';
import { savePolicyDraft } from '../config/draft.ts';
import { approvalPathFor, loadProject, type ProjectPaths } from '../config/loader.ts';
import { formatError } from '../cli/exit-codes.ts';
import { compareRuns } from '../engine/compare.ts';
import { exportReports } from '../report/index.ts';
import { ConfigError, SecurityError, ValidationError } from '../shared/errors.ts';
import { listRunIds, loadRun, runDirOf } from '../shared/run-store.ts';
import { resolveEvidencePath } from '../shared/safe-path.ts';
import type { Outcome, RunFile } from '../shared/types.ts';
import type { RunEvent, RunHub } from './hub.ts';
import { isAllowedUiRequest } from './security.ts';

export interface UiAppOptions {
  /** Random per-server secret; the browser trades it for an HttpOnly cookie. */
  token: string;
  /** Bound port, known after listen. */
  port: () => number;
  /** Built UI (`dist/ui`). */
  uiDir: string;
  runsDir: string;
  mode: 'live' | 'replay';
  demo: boolean;
  /** Live mode: source of the current grid. */
  hub?: RunHub;
  /** Replay mode: the run to replay. */
  replayRun?: RunFile;
  /** Enables the policy editor (F43). Absent for the demo. */
  project?: ProjectPaths & { root: string };
}

export interface UiState {
  mode: 'live' | 'replay';
  demo: boolean;
  run: RunFile | null;
  features: { policy: boolean; compare: boolean };
}

const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const MIME: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

const KEEPALIVE_MS = 15_000;

/** Files `roleproof report` writes; anything else in the report directory stays unreachable. */
const REPORT_FILES: Record<string, string> = {
  'report-id.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'report-en.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'report-id.html': 'text/html; charset=utf-8',
  'report-en.html': 'text/html; charset=utf-8',
  'fix-prompt.md': 'text/markdown; charset=utf-8',
};

const policyEditSchema = z.strictObject({
  routes: z.array(
    z.strictObject({
      id: z.string().min(1),
      expect: z.record(z.string().min(1), z.enum(['allow', 'deny'])),
      marker: z.string().nullable(),
    }),
  ),
});

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Route labels for a comparison. The two runs may come from different products, so the union is used
 * and the newer run wins when both define the same route id.
 */
function comparisonRoutes(base: RunFile, head: RunFile) {
  const routes = new Map<string, { id: string; name: string; path: string }>();
  for (const route of base.routes) routes.set(route.id, route);
  for (const route of head.routes) routes.set(route.id, route);
  return [...routes.values()];
}

function countOutcomes(run: RunFile): Record<Outcome, number> {
  const counts: Record<Outcome, number> = { OK: 0, LEAK: 0, BLOCKED: 0, REVIEW: 0, NOT_TESTED: 0 };
  for (const cell of run.cells) counts[cell.outcome]++;
  return counts;
}

function clientError(c: Context, error: unknown) {
  if (
    error instanceof ZodError ||
    error instanceof ValidationError ||
    error instanceof ConfigError ||
    error instanceof SecurityError ||
    error instanceof SyntaxError
  ) {
    return c.json({ error: formatError(error) }, 400);
  }
  throw error;
}

/**
 * Local UI server (PRD 10 "Server UI Lokal"): Host/Origin validation, session token moved into an
 * HttpOnly SameSite=Strict cookie, CSP without external sources, evidence paths confined to the run
 * directory. Serves the live grid, replay, policy editor and compare screens.
 */
export function createUiApp(options: UiAppOptions): Hono {
  const app = new Hono();
  const cookieName = (): string => `roleproof_${options.port()}`;

  app.use('*', async (c, next) => {
    const allowed = isAllowedUiRequest(
      { host: c.req.header('host'), origin: c.req.header('origin') },
      options.port(),
    );
    if (!allowed) return c.text('Forbidden', 403);
    await next();
    c.header('Content-Security-Policy', CSP);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('Cross-Origin-Opener-Policy', 'same-origin');
    c.header('Cross-Origin-Resource-Policy', 'same-origin');
  });

  app.use('*', async (c, next) => {
    const url = new URL(c.req.url);
    const offered = url.searchParams.get('token');
    if (offered !== null && c.req.method === 'GET') {
      if (!sameSecret(offered, options.token)) return c.text('Invalid session token', 403);
      setCookie(c, cookieName(), options.token, {
        httpOnly: true,
        sameSite: 'Strict',
        path: '/',
      });
      url.searchParams.delete('token');
      return c.redirect(`${url.pathname}${url.search}`, 302);
    }
    const cookie = getCookie(c, cookieName());
    if (cookie === undefined || !sameSecret(cookie, options.token)) {
      return c.text('Open the link printed by RoleProof in the terminal.', 401);
    }
    await next();
  });

  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  const features = async (): Promise<UiState['features']> => ({
    policy: options.project !== undefined,
    compare: (await listRunIds(options.runsDir)).length >= 2,
  });

  const state = (f: UiState['features']): UiState => ({
    mode: options.mode,
    demo: options.demo,
    run: options.mode === 'live' ? (options.hub?.current() ?? null) : (options.replayRun ?? null),
    features: f,
  });

  app.get('/api/state', async (c) => c.json(state(await features())));

  app.get('/api/events', (c) =>
    streamSSE(c, async (stream) => {
      let chain = Promise.resolve();
      const send = (event: string, data: unknown): void => {
        chain = chain
          .then(() => stream.writeSSE({ event, data: JSON.stringify(data) }))
          .catch(() => stream.abort());
      };
      const f = await features();
      const unsubscribe =
        options.mode === 'live' && options.hub
          ? options.hub.subscribe((event: RunEvent) => {
              if (event.type === 'cell') send('cell', { runId: event.runId, cell: event.cell });
              else send('run', event.run);
            })
          : () => {};
      send('state', state(f));
      const keepalive = setInterval(() => {
        chain = chain
          .then(() => stream.write(': keepalive\n\n'))
          .then(
            () => undefined,
            () => stream.abort(),
          );
      }, KEEPALIVE_MS);
      const closed = Promise.withResolvers<undefined>();
      stream.onAbort(() => closed.resolve(undefined));
      await closed.promise;
      clearInterval(keepalive);
      unsubscribe();
    }),
  );

  app.get('/api/evidence/:runId/*', async (c) => {
    const runId = c.req.param('runId');
    const prefix = `/api/evidence/${runId}/`;
    try {
      const rel = decodeURIComponent(c.req.path.slice(prefix.length));
      if (extname(rel).toLowerCase() !== '.png') return c.text('Not found', 404);
      const file = await resolveEvidencePath(runDirOf(options.runsDir, runId), rel);
      return c.body(new Uint8Array(await readFile(file)), 200, { 'Content-Type': 'image/png' });
    } catch {
      return c.text('Not found', 404);
    }
  });

  const policyView = async () => {
    const project = await loadProject(options.project);
    const hash = computePolicyHash(
      project.policy,
      project.config.actors,
      project.config.target.baseUrl,
    );
    return {
      status: policyStatusFor(hash, await loadApproval(approvalPathFor(project.root))),
      actors: project.config.actors.map((a) => ({ id: a.id, role: a.role, auth: a.auth })),
      routes: project.policy.routes,
    };
  };

  app.get('/api/policy', async (c) => {
    if (!options.project) return c.text('Not found', 404);
    try {
      return c.json(await policyView());
    } catch (error) {
      return clientError(c, error);
    }
  });

  app.put('/api/policy', async (c) => {
    if (!options.project) return c.text('Not found', 404);
    // State change: require an explicit same-origin Origin (checked above) and a JSON body.
    if (c.req.header('origin') === undefined) return c.text('Origin required', 403);
    if (!c.req.header('content-type')?.startsWith('application/json')) {
      return c.json({ error: 'Content-Type must be application/json' }, 415);
    }
    try {
      const edit = policyEditSchema.parse(await c.req.json());
      const project = await loadProject(options.project);
      const routes = new Map(project.policy.routes.map((r) => [r.id, structuredClone(r)]));
      for (const change of edit.routes) {
        const route = routes.get(change.id);
        if (!route) throw new ValidationError('Unknown route', 'routes.id', change.id);
        route.expect = change.expect;
        const marker = change.marker?.trim();
        if (marker) route.evidence.marker = marker;
        else delete route.evidence.marker;
      }
      await savePolicyDraft(project.root, project.policyPath, project.config, {
        ...project.policy,
        routes: [...routes.values()],
      });
      return c.json(await policyView());
    } catch (error) {
      return clientError(c, error);
    }
  });

  app.get('/api/runs', async (c) => {
    const list = [];
    for (const runId of await listRunIds(options.runsDir)) {
      try {
        const { run } = await loadRun(options.runsDir, runId);
        list.push({
          runId,
          product: run.product,
          state: run.state,
          policyStatus: run.policyStatus,
          startedAt: run.startedAt,
          counts: countOutcomes(run),
        });
      } catch {
        // Unreadable or older-schema run: not comparable, skip it.
      }
    }
    return c.json(list);
  });

  app.get('/api/compare', async (c) => {
    const base = c.req.query('base');
    const head = c.req.query('head');
    if (!base || !head) return c.json({ error: 'base and head are required' }, 400);
    try {
      const [a, b] = await Promise.all([
        loadRun(options.runsDir, base),
        loadRun(options.runsDir, head),
      ]);
      return c.json({ ...compareRuns(a.run, b.run), routes: comparisonRoutes(a.run, b.run) });
    } catch (error) {
      if (error instanceof ValidationError && error.field === 'runId') {
        return c.json({ error: error.message }, 404);
      }
      return clientError(c, error);
    }
  });

  app.post('/api/runs/:runId/report', async (c) => {
    // State change: writing report files requires an explicit same-origin Origin.
    if (c.req.header('origin') === undefined) return c.text('Origin required', 403);
    try {
      const runId = c.req.param('runId');
      const dir = join(runDirOf(options.runsDir, runId), 'report');
      await exportReports(runDirOf(options.runsDir, runId));
      const files = Object.keys(REPORT_FILES).map((name) => ({
        name,
        url: `/api/report/${encodeURIComponent(runId)}/${encodeURIComponent(name)}`,
      }));
      return c.json({ runId, dir, files });
    } catch (error) {
      return clientError(c, error);
    }
  });

  app.get('/api/report/:runId/:name', async (c) => {
    const name = c.req.param('name');
    const type = REPORT_FILES[name];
    if (type === undefined) return c.text('Not found', 404);
    try {
      const dir = join(runDirOf(options.runsDir, c.req.param('runId')), 'report');
      const file = await resolveEvidencePath(dir, name);
      return c.body(new Uint8Array(await readFile(file)), 200, {
        'Content-Type': type,
        'Content-Disposition': `inline; filename="${name}"`,
      });
    } catch {
      return c.text('Not found', 404);
    }
  });

  app.all('/api/*', (c) => c.text('Not found', 404));

  app.get('/assets/*', async (c) => {
    try {
      const file = await resolveEvidencePath(
        options.uiDir,
        decodeURIComponent(c.req.path.slice(1)),
      );
      return c.body(new Uint8Array(await readFile(file)), 200, {
        'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
      });
    } catch {
      return c.text('Not found', 404);
    }
  });

  app.get('*', async (c) => {
    try {
      return c.html(await readFile(`${options.uiDir}/index.html`, 'utf8'));
    } catch {
      return c.text('UI not built. Run `npm run build:ui`.', 503);
    }
  });

  return app;
}
