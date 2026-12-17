import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { parse } from 'yaml';
import { slugFromPath, statusFor, uniqueId, type DiscoveredRoute } from './types.ts';

/**
 * OpenAPI / Swagger discovery: reads the spec the project already publishes (JSON or YAML) and
 * turns every GET operation into a route. This is the stack-agnostic path for Django, Rails,
 * FastAPI, Spring and anything else that documents its API — names come from the project, never
 * from RoleProof.
 */

const SPEC_NAMES = [
  'openapi.json',
  'openapi.yaml',
  'openapi.yml',
  'swagger.json',
  'swagger.yaml',
  'swagger.yml',
  join('docs', 'openapi.json'),
  join('docs', 'openapi.yaml'),
  join('public', 'openapi.json'),
  join('public', 'swagger.json'),
  join('api', 'openapi.json'),
];

interface Operation {
  summary?: unknown;
  description?: unknown;
  operationId?: unknown;
}

interface Spec {
  servers?: Array<{ url?: unknown }>;
  basePath?: unknown;
  paths?: Record<string, Record<string, Operation | unknown>>;
}

function isSpecFile(file: string): boolean {
  return /\.(json|ya?ml)$/i.test(file);
}

async function tryRead(file: string): Promise<Spec | null> {
  try {
    const text = await readFile(file, 'utf8');
    const data: unknown = extname(file).toLowerCase() === '.json' ? JSON.parse(text) : parse(text);
    if (typeof data !== 'object' || data === null) return null;
    const spec = data as Spec;
    return typeof spec.paths === 'object' && spec.paths !== null ? spec : null;
  } catch {
    return null;
  }
}

/** First spec found in the conventional locations, in priority order. */
export async function findOpenApiSpec(root: string): Promise<string | null> {
  for (const name of SPEC_NAMES) {
    const file = join(root, name);
    if (isSpecFile(file) && (await tryRead(file)) !== null) return file;
  }
  return null;
}

/** Path prefix declared by the spec (`servers[0].url` pathname, or Swagger 2 `basePath`). */
function specPrefix(spec: Spec): string {
  const server = spec.servers?.[0]?.url;
  if (typeof server === 'string') {
    try {
      const pathname = new URL(server).pathname;
      if (pathname !== '/') return pathname.replace(/\/$/, '');
    } catch {
      if (server.startsWith('/')) return server.replace(/\/$/, '');
    }
  }
  if (typeof spec.basePath === 'string' && spec.basePath.startsWith('/')) {
    return spec.basePath.replace(/\/$/, '');
  }
  return '';
}

export async function discoverOpenApi(file: string): Promise<DiscoveredRoute[]> {
  const spec = await tryRead(file);
  if (spec === null) return [];
  const prefix = specPrefix(spec);
  const taken = new Set<string>();
  const routes: DiscoveredRoute[] = [];
  const seen = new Set<string>();
  for (const [rawPath, operations] of Object.entries(spec.paths ?? {})) {
    if (!rawPath.startsWith('/') || operations === null || typeof operations !== 'object') continue;
    if (!('get' in operations)) continue;
    const path = `${prefix}${rawPath}`.replace(/\/{2,}/g, '/');
    if (seen.has(path)) continue;
    seen.add(path);
    const get = operations.get as Operation;
    const name =
      (typeof get.summary === 'string' && get.summary.trim()) ||
      (typeof get.operationId === 'string' && get.operationId.trim()) ||
      path;
    const dynamic = /\{[^}]+\}/.test(path);
    routes.push({
      id: uniqueId(slugFromPath(path), taken),
      name,
      path,
      source: 'openapi',
      kind: dynamic ? 'object' : 'list',
      middleware: [],
      ...statusFor(path, dynamic),
    });
  }
  return routes.sort((a, b) => a.path.localeCompare(b.path));
}
