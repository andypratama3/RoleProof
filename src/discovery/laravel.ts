import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import { ConfigError } from '../shared/errors.ts';
import { slugFromPath, statusFor, uniqueId, type DiscoveredRoute } from './types.ts';

export interface LaravelOptions {
  projectRoot: string;
  confirm: (message: string) => Promise<boolean>;
  exec?: (cmd: string, args: string[], cwd: string) => Promise<string>;
}

const routeListSchema = z.array(
  z.object({
    method: z.string(),
    uri: z.string(),
    name: z.string().nullable().optional(),
    middleware: z
      .union([z.array(z.string()), z.string()])
      .nullable()
      .optional(),
  }),
);

/** First path segments owned by debug tools, asset serving or framework plumbing (Req 7.4). */
const IGNORED_FIRST_SEGMENTS: Readonly<Record<string, true>> = {
  _ignition: true,
  _debugbar: true,
  telescope: true,
  horizon: true,
  livewire: true,
  storage: true,
};

const CONFIRM_MESSAGE =
  'Laravel discovery runs `php artisan route:list --json`, which boots the target application ' +
  '(service providers and config code execute). Continue?';

function isIgnored(uri: string): boolean {
  const first = uri.split('/', 1)[0] ?? '';
  if (IGNORED_FIRST_SEGMENTS[first] || /^livewire-/.test(first)) return true;
  return uri === 'sanctum/csrf-cookie' || uri.startsWith('sanctum/csrf-cookie/');
}

function middlewareList(raw: string[] | string | null | undefined): string[] {
  if (raw == null) return [];
  const list = typeof raw === 'string' ? raw.split(/[\n,]/) : raw;
  return list.map((m) => m.trim()).filter((m) => m !== '');
}

function isAuthMiddleware(name: string): boolean {
  return (
    name === 'auth' ||
    name.startsWith('auth:') ||
    name.startsWith('auth.') ||
    /\\Authenticate(?:WithBasicAuth)?(?::|$)/.test(name)
  );
}

/** Parses Laravel 10/11 `route:list --json` output. Middleware is a hint, never proof of access. */
export function parseLaravelRouteList(json: string): DiscoveredRoute[] {
  const rows = routeListSchema.parse(JSON.parse(json));
  const taken = new Set<string>();
  const routes: DiscoveredRoute[] = [];
  for (const row of rows) {
    const methods = row.method.split('|');
    if (!methods.includes('GET')) continue;
    const uri = row.uri.replace(/^\/+/, '');
    if (isIgnored(uri)) continue;
    const path = `/${uri}`;
    const dynamic = /\{[^}]+\}/.test(path);
    const middleware = middlewareList(row.middleware);
    const kind = !middleware.some(isAuthMiddleware) ? 'public' : dynamic ? 'object' : 'list';
    routes.push({
      id: uniqueId(slugFromPath(path), taken),
      name: row.name ?? path,
      path,
      source: 'laravel',
      kind,
      middleware,
      ...statusFor(path, dynamic),
    });
  }
  return routes;
}

const execFileAsync = promisify(execFile);

async function defaultExec(cmd: string, args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync(cmd, args, { cwd, maxBuffer: 32 * 1024 * 1024 });
  return stdout;
}

/** Req 7.1-7.2: asks before booting the app; execFile without a shell, so no interpolation. */
export async function discoverLaravel(options: LaravelOptions): Promise<DiscoveredRoute[]> {
  if (!(await options.confirm(CONFIRM_MESSAGE))) {
    throw new ConfigError('Laravel discovery cancelled: running artisan was not confirmed');
  }
  const exec = options.exec ?? defaultExec;
  const stdout = await exec('php', ['artisan', 'route:list', '--json'], options.projectRoot);
  return parseLaravelRouteList(stdout);
}
