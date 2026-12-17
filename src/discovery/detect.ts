import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { discoverLaravel } from './laravel.ts';
import { discoverNextjs } from './nextjs.ts';
import { discoverNode } from './node.ts';
import { discoverOpenApi, findOpenApiSpec } from './openapi.ts';
import type { DiscoveredRoute } from './types.ts';

/** Stacks `roleproof discover` can detect; each maps to one or more adapters. */
export type DetectedStack = 'nextjs' | 'laravel' | 'node' | 'openapi';

export interface Detection {
  stack: DetectedStack;
  evidence: string;
}

const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  );

async function readJson(path: string): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const NODE_ROUTER_PACKAGES = [
  'express',
  'hono',
  'fastify',
  '@nestjs/core',
  '@nestjs/common',
  'koa',
  '@koa/router',
  'koa-router',
];

/**
 * Detects the project's stack from files the project already has (package.json, composer.json,
 * Next.js directories, an OpenAPI/Swagger document). The result picks the discovery adapter;
 * every route, name and marker still comes from the target project.
 */
export async function detectStack(root: string): Promise<Detection | null> {
  const pkg = await readJson(join(root, 'package.json'));
  const deps: Record<string, unknown> = {
    ...(pkg?.dependencies as object | undefined),
    ...(pkg?.devDependencies as object | undefined),
  };

  // Next.js: a dependency on next, or the App/Pages Router directories themselves.
  if (typeof deps.next === 'string')
    return { stack: 'nextjs', evidence: 'package.json depends on next' };
  for (const config of ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs']) {
    if (await exists(join(root, config))) return { stack: 'nextjs', evidence: config };
  }
  for (const dir of ['app', 'src/app', 'pages', 'src/pages']) {
    if (!(await exists(join(root, dir)))) continue;
    // `app/` alone could belong to another framework; require at least one page file.
    if ((await discoverNextjs(root)).some((r) => r.source === 'nextjs')) {
      return { stack: 'nextjs', evidence: `${dir}/ holds page files` };
    }
  }

  // Laravel: artisan plus the framework in composer.json.
  if ((await exists(join(root, 'artisan'))) && (await exists(join(root, 'composer.json')))) {
    const composer = await readFile(join(root, 'composer.json'), 'utf8').catch(() => '');
    if (composer.includes('laravel/framework')) {
      return { stack: 'laravel', evidence: 'artisan and laravel/framework in composer.json' };
    }
  }

  // An OpenAPI/Swagger document is the most explicit route list a project can publish.
  const spec = await findOpenApiSpec(root);
  if (spec !== null) return { stack: 'openapi', evidence: spec.slice(root.length + 1) };

  // Node routers: dependency plus source to scan (presence alone is not proof).
  const router = NODE_ROUTER_PACKAGES.find((name) => typeof deps[name] === 'string');
  if (router !== undefined && (await discoverNode(root)).length > 0) {
    return { stack: 'node', evidence: `package.json depends on ${router}` };
  }
  return null;
}

/** Runs the adapter for a detected (or explicitly named) stack. */
export async function runDiscovery(
  stack: DetectedStack,
  root: string,
  confirmLaravel: (message: string) => Promise<boolean>,
): Promise<DiscoveredRoute[]> {
  if (stack === 'nextjs') return discoverNextjs(root);
  if (stack === 'node') return discoverNode(root);
  if (stack === 'openapi') {
    const file = await findOpenApiSpec(root);
    if (file !== null) return discoverOpenApi(file);
    // No conventional file: fall back to source parsing so a spec path typo is not fatal.
    return discoverNode(root);
  }
  return discoverLaravel({ projectRoot: root, confirm: confirmLaravel });
}
