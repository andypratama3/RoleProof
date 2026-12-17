import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { slugFromPath, statusFor, uniqueId, type DiscoveredRoute } from './types.ts';

const PAGE_FILE = /^page\.(?:tsx|ts|jsx|js|mdx)$/;
const PAGES_FILE = /\.(?:tsx|ts|jsx|js|mdx)$/;
const APP_DIRS = ['app', join('src', 'app')] as const;
const PAGES_DIRS = ['pages', join('src', 'pages')] as const;
const SKIP_DIRS: Readonly<Record<string, true>> = {
  node_modules: true,
  '.next': true,
  '.git': true,
  dist: true,
  build: true,
  coverage: true,
};

type SegmentAction = { skip: true } | { skip: false; urlSegment: string | null; dynamic: boolean };

/**
 * Next.js App Router folder conventions (Req 7.7):
 * - `(group)` adds nothing to the URL but its children are routes;
 * - `_private` folders are not routable; `%5F` is an escaped literal underscore;
 * - `@slot` parallel routes render inside their parent URL, so they add no route of their own;
 * - `(.)x`, `(..)x`, `(...)x` intercepting routes only exist during soft navigation.
 */
function classifySegment(name: string): SegmentAction {
  if (name.startsWith('.') || name.startsWith('_') || name.startsWith('@')) return { skip: true };
  if (/^\(\.{1,3}\)/.test(name)) return { skip: true };
  if (/^\(.*\)$/.test(name)) return { skip: false, urlSegment: null, dynamic: false };
  const urlSegment = name.replace(/^%5F/i, '_');
  return { skip: false, urlSegment, dynamic: /^\[.+\]$/.test(name) };
}

async function pagesIn(dir: string): Promise<string[] | null> {
  try {
    return (await readdir(dir)).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function collectPages(
  dir: string,
  segments: readonly string[],
  dynamic: boolean,
  found: Map<string, boolean>,
): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  for (const entry of entries) {
    if (entry.isFile() && PAGE_FILE.test(entry.name)) {
      const path = `/${segments.join('/')}`;
      if (!found.has(path)) found.set(path, dynamic);
    } else if (entry.isDirectory()) {
      const action = classifySegment(entry.name);
      if (action.skip) continue;
      await collectPages(
        join(dir, entry.name),
        action.urlSegment === null ? segments : [...segments, action.urlSegment],
        dynamic || action.dynamic,
        found,
      );
    }
  }
}

/**
 * Pages Router (`pages/**`), for projects that have not moved to the App Router:
 * `pages/index.tsx` is `/`, `pages/blog/[slug].tsx` is `/blog/[slug]`, `_app`, `_document`,
 * `_error` and `pages/api/**` are not pages a browser opens.
 */
async function collectPagesRouter(
  dir: string,
  segments: readonly string[],
  dynamic: boolean,
  found: Map<string, boolean>,
): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (
        SKIP_DIRS[entry.name] === true ||
        entry.name.startsWith('.') ||
        entry.name.startsWith('_')
      ) {
        continue;
      }
      const segment = entry.name.replace(/^%5F/i, '_');
      const isDynamic = /^\[.+\]$/.test(entry.name);
      // `api/` holds server endpoints, never pages that render HTML.
      if (segments.length === 0 && entry.name === 'api') continue;
      await collectPagesRouter(
        join(dir, entry.name),
        [...segments, segment],
        dynamic || isDynamic,
        found,
      );
      continue;
    }
    if (!entry.isFile() || !PAGES_FILE.test(entry.name) || entry.name.endsWith('.d.ts')) continue;
    const base = entry.name.replace(PAGES_FILE, '');
    if (base.startsWith('_') || base === 'middleware') continue;
    const isDynamic = /\[.+\]/.test(base);
    const last = base === 'index' ? [] : [base];
    const path = `/${[...segments, ...last].join('/')}`;
    const normalized = path === '/' ? path : path.replace(/\/$/, '');
    if (!found.has(normalized)) found.set(normalized, dynamic || isDynamic);
  }
}

/** Filesystem scan only; project code is never imported or executed. Symlinks are not followed. */
export async function discoverNextjs(projectRoot: string): Promise<DiscoveredRoute[]> {
  const found = new Map<string, boolean>();
  for (const appDir of APP_DIRS) await collectPages(join(projectRoot, appDir), [], false, found);
  for (const pagesDir of PAGES_DIRS) {
    await collectPagesRouter(join(projectRoot, pagesDir), [], false, found);
  }
  const taken = new Set<string>();
  return [...found.keys()].sort().map((path): DiscoveredRoute => ({
    id: uniqueId(slugFromPath(path), taken),
    name: path,
    path,
    source: 'nextjs',
    kind: found.get(path) ? 'object' : 'list',
    middleware: [],
    ...statusFor(path, found.get(path) === true),
  }));
}

/** True when the project looks like a Next.js app (used by `--stack auto`). */
export async function isNextjsProject(root: string): Promise<boolean> {
  for (const dir of APP_DIRS) if ((await pagesIn(join(root, dir))) !== null) return true;
  for (const dir of PAGES_DIRS) if ((await pagesIn(join(root, dir))) !== null) return true;
  return false;
}
