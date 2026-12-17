import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { policySchema, type Policy } from '../../src/config/schema.ts';
import { draftPolicy } from '../../src/discovery/draft.ts';
import { discoverLaravel, parseLaravelRouteList } from '../../src/discovery/laravel.ts';
import { parseManualRoutes } from '../../src/discovery/manual.ts';
import { discoverNextjs } from '../../src/discovery/nextjs.ts';
import type { DiscoveredRoute } from '../../src/discovery/types.ts';

const laravelJson = await readFile(
  new URL('../fixtures/discovery/laravel-route-list.json', import.meta.url),
  'utf8',
);

describe('parseLaravelRouteList', () => {
  const routes = parseLaravelRouteList(laravelJson);
  const byPath = new Map(routes.map((r) => [r.path, r]));

  it('keeps GET routes and drops debug, asset, framework and POST-only routes', () => {
    expect(routes.map((r) => r.path)).toEqual([
      '/',
      '/dashboard',
      '/guru/rapor/{rapor}',
      '/logout',
      '/up',
    ]);
  });

  it('classifies status, kind, middleware and name', () => {
    expect(byPath.get('/')).toMatchObject({
      id: 'home',
      name: '/',
      kind: 'public',
      status: 'ready',
      source: 'laravel',
      middleware: ['web'],
    });
    expect(byPath.get('/dashboard')).toMatchObject({
      id: 'dashboard',
      name: 'dashboard',
      kind: 'list',
      status: 'ready',
      middleware: ['web', 'auth', 'verified'],
    });
    expect(byPath.get('/guru/rapor/{rapor}')).toMatchObject({
      id: 'guru-rapor-rapor',
      kind: 'object',
      status: 'NEEDS_FIXTURE',
    });
    expect(byPath.get('/logout')).toMatchObject({ status: 'SKIPPED_RISKY' });
  });

  it('accepts newline-separated middleware strings from older Laravel', () => {
    const [route] = parseLaravelRouteList(
      JSON.stringify([{ method: 'GET|HEAD', uri: 'admin', name: null, middleware: 'web\nauth' }]),
    );
    expect(route).toMatchObject({ middleware: ['web', 'auth'], kind: 'list' });
  });
});

describe('discoverLaravel', () => {
  it('throws and never executes artisan when the user declines', async () => {
    const exec = vi.fn(async () => '[]');
    const confirm = vi.fn(async () => false);
    await expect(discoverLaravel({ projectRoot: '/tmp/x', confirm, exec })).rejects.toThrow(
      /cancelled/,
    );
    expect(confirm).toHaveBeenCalledOnce();
    expect(exec).not.toHaveBeenCalled();
  });

  it('runs php artisan route:list --json in the project root after confirmation', async () => {
    const exec = vi.fn(async () => laravelJson);
    const routes = await discoverLaravel({
      projectRoot: '/srv/app',
      confirm: async () => true,
      exec,
    });
    expect(exec).toHaveBeenCalledWith('php', ['artisan', 'route:list', '--json'], '/srv/app');
    expect(routes).toHaveLength(5);
  });
});

describe('discoverNextjs', () => {
  let root: string | undefined;
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
  });

  async function touch(rel: string): Promise<void> {
    const file = join(root as string, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, 'export default function Page() { throw new Error("executed"); }\n');
  }

  it('maps App Router pages to paths without executing code', async () => {
    root = await mkdtemp(join(tmpdir(), 'roleproof-next-'));
    for (const rel of [
      'app/page.tsx',
      'app/(marketing)/about/page.mdx',
      'app/(dashboard)/guru/rapor/page.tsx',
      'app/(dashboard)/guru/rapor/[id]/page.tsx',
      'app/_components/widget/page.tsx',
      'app/@modal/login/page.tsx',
      'app/feed/(..)photo/[id]/page.tsx',
      'app/feed/page.js',
      'app/docs/[...slug]/page.tsx',
      'app/shop/[[...slug]]/page.jsx',
      'app/api/health/route.ts',
      'app/logout/page.tsx',
      'src/app/settings/page.ts',
    ]) {
      await touch(rel);
    }

    const routes = await discoverNextjs(root);
    const summary = routes.map((r) => [r.path, r.status, r.kind]);
    expect(summary).toEqual([
      ['/', 'ready', 'list'],
      ['/about', 'ready', 'list'],
      ['/docs/[...slug]', 'NEEDS_FIXTURE', 'object'],
      ['/feed', 'ready', 'list'],
      ['/guru/rapor', 'ready', 'list'],
      ['/guru/rapor/[id]', 'NEEDS_FIXTURE', 'object'],
      ['/logout', 'SKIPPED_RISKY', 'list'],
      ['/settings', 'ready', 'list'],
      ['/shop/[[...slug]]', 'NEEDS_FIXTURE', 'object'],
    ]);
    expect(new Set(routes.map((r) => r.id)).size).toBe(routes.length);
    expect(routes.every((r) => r.source === 'nextjs')).toBe(true);
  });

  it('returns nothing when there is no app directory', async () => {
    root = await mkdtemp(join(tmpdir(), 'roleproof-next-'));
    await expect(discoverNextjs(root)).resolves.toEqual([]);
  });
});

describe('parseManualRoutes', () => {
  it('parses a YAML list and dedupes ids', () => {
    const routes = parseManualRoutes(
      '- path: /rapor\n  name: Rapor\n- path: /rapor/{id}\n- path: /Rapor\n- path: /akun/delete\n',
    );
    expect(routes.map((r) => [r.id, r.name, r.status])).toEqual([
      ['rapor', 'Rapor', 'ready'],
      ['rapor-id', '/rapor/{id}', 'NEEDS_FIXTURE'],
      ['rapor-2', '/Rapor', 'ready'],
      ['akun-delete', '/akun/delete', 'SKIPPED_RISKY'],
    ]);
  });

  it('rejects relative paths and unknown keys', () => {
    expect(() => parseManualRoutes('- path: rapor\n')).toThrow();
    expect(() => parseManualRoutes('- path: /rapor\n  expect: allow\n')).toThrow();
  });
});

describe('draftPolicy', () => {
  const found = (overrides: Partial<DiscoveredRoute> & { path: string }): DiscoveredRoute => ({
    id: overrides.path.slice(1).replace(/\//g, '-') || 'home',
    name: overrides.path,
    source: 'laravel',
    kind: 'list',
    status: 'ready',
    middleware: [],
    note: null,
    ...overrides,
  });

  it('drafts deny-for-everyone routes that pass policySchema', () => {
    const policy = draftPolicy(
      [
        found({ path: '/', kind: 'public' }),
        found({ path: '/dashboard', name: 'dashboard' }),
        found({ path: '/rapor/{id}', status: 'NEEDS_FIXTURE' }),
        found({ path: '/logout', status: 'SKIPPED_RISKY' }),
      ],
      ['guru', 'siswa'],
    );
    expect(policySchema.safeParse(policy).success).toBe(true);
    expect(policy.routes.map((r) => r.id)).toEqual(['home', 'dashboard']);
    expect(policy.routes[1]).toEqual({
      id: 'dashboard',
      name: 'dashboard',
      path: '/dashboard',
      kind: 'list',
      source: 'laravel',
      evidence: { marker: 'dashboard' },
      expect: { guru: 'deny', siswa: 'deny' },
    });
  });

  it('keeps existing expectations and evidence, adds new actors as deny, dedupes ids', () => {
    const existing: Policy = {
      version: 1,
      routes: [
        {
          id: 'dashboard',
          name: 'Dasbor',
          path: '/dashboard',
          kind: 'list',
          source: 'manual',
          evidence: { marker: 'Selamat datang', canary: 'CNRY-1' },
          expect: { guru: 'allow' },
        },
        {
          id: 'rapor',
          name: 'Rapor lama',
          path: '/rapor-lama',
          kind: 'list',
          source: 'manual',
          evidence: { marker: 'Rapor' },
          expect: { guru: 'allow', siswa: 'deny' },
        },
      ],
    };
    const policy = draftPolicy(
      [found({ path: '/dashboard' }), found({ path: '/rapor', id: 'rapor' })],
      ['guru', 'siswa'],
      existing,
    );
    expect(policySchema.safeParse(policy).success).toBe(true);
    expect(policy.routes.map((r) => [r.id, r.path])).toEqual([
      ['dashboard', '/dashboard'],
      ['rapor-2', '/rapor'],
      ['rapor', '/rapor-lama'],
    ]);
    expect(policy.routes[0]).toMatchObject({
      name: 'Dasbor',
      evidence: { marker: 'Selamat datang', canary: 'CNRY-1' },
      expect: { guru: 'allow', siswa: 'deny' },
    });
    expect(policy.routes[2]?.expect).toEqual({ guru: 'allow', siswa: 'deny' });
  });
});
