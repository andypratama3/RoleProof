import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectStack, runDiscovery } from '../../src/discovery/detect.ts';
import { discoverNextjs } from '../../src/discovery/nextjs.ts';
import { discoverNode } from '../../src/discovery/node.ts';
import { discoverOpenApi } from '../../src/discovery/openapi.ts';

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'rp-discover-'));
  for (const [rel, content] of Object.entries(files)) {
    const file = join(root, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  return root;
}

const get = (routes: Array<{ path: string; name: string; source: string }>) =>
  routes.map((r) => [r.path, r.name, r.source]);

describe('node discovery, dynamic from project source', () => {
  let root: string | undefined;
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
  });

  it('parses Express routers, mounted sub-routers, and ignores axios and POST', async () => {
    root = await project({
      'package.json': JSON.stringify({ dependencies: { express: '5.0.0' } }),
      'src/app.js': `
        const express = require('express');
        const axios = require('axios');
        const { router: adminRouter } = require('./admin');
        const app = express();
        const api = axios.create();
        app.get('/', (_, res) => res.send('home'));
        app.post('/submit', () => {});
        app.use('/admin', adminRouter);
        api.get('/remote');
        app.listen(3000);
      `,
      'src/admin/index.ts': `
        import { Router } from 'express';
        export const router = Router();
        router.get('/users', (_, res) => {});
        router.get('/reports/:id', (_, res) => {});
        router.post('/users', (_, res) => {});
      `,
    });
    const routes = await discoverNode(root);
    expect(get(routes)).toEqual([
      ['/', '/', 'node'],
      ['/admin/reports/:id', '/admin/reports/:id', 'node'],
      ['/admin/users', '/admin/users', 'node'],
    ]);
    expect(routes.find((r) => r.path === '/admin/reports/:id')).toMatchObject({
      kind: 'object',
      status: 'NEEDS_FIXTURE',
    });
  });

  it('parses Hono basePath and chained factories, Fastify route objects, Nest controllers', async () => {
    root = await project({
      'src/hono.ts': `
        import { Hono } from 'hono';
        const base = new Hono().basePath('/api');
        base.get('/health', (c) => c.text('ok'));
        const users = new Hono();
        users.get('/:id', (c) => c.text('u'));
        base.route('/users', users);
      `,
      'src/fastify.ts': `
        import Fastify from 'fastify';
        const fastify = Fastify();
        fastify.get('/ping', async () => ({ ok: true }));
        fastify.route({ method: ['POST', 'GET'], url: '/items/:id', handler: async () => ({}) });
        fastify.route({ method: 'POST', url: '/write' });
      `,
      'src/users.controller.ts': `
        @Controller('v2/users')
        class UsersController {
          @Get()
          list() {}
          @Get(':id')
          one() {}
          @Post()
          create() {}
        }
      `,
    });
    const routes = await discoverNode(root);
    expect(get(routes)).toEqual([
      ['/api/health', '/api/health', 'node'],
      ['/api/users/:id', '/api/users/:id', 'node'],
      ['/items/:id', '/items/:id', 'node'],
      ['/ping', '/ping', 'node'],
      ['/v2/users', 'list', 'node'],
      ['/v2/users/:id', 'one', 'node'],
    ]);
  });

  it('never fails on unreadable or non-JS files', async () => {
    root = await project({ 'src/broken.ts': 'export const x = (', 'README.md': '# no routes' });
    await expect(discoverNode(root)).resolves.toEqual([]);
  });
});

describe('OpenAPI discovery', () => {
  let root: string | undefined;
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
  });

  it('reads JSON and YAML specs, uses summary names and server prefix, skips POST-only', async () => {
    root = await project({
      'openapi.yaml': `servers:
  - url: http://localhost:8000/api/v1
paths:
  /health:
    get:
      summary: Health check
  /users/{user_id}:
    get:
      operationId: read_user
    post:
      summary: Create user
  /write:
    post:
      summary: Write only
`,
    });
    const routes = await discoverOpenApi(join(root, 'openapi.yaml'));
    expect(get(routes)).toEqual([
      ['/api/v1/health', 'Health check', 'openapi'],
      ['/api/v1/users/{user_id}', 'read_user', 'openapi'],
    ]);
    expect(routes[1]).toMatchObject({ status: 'NEEDS_FIXTURE', kind: 'object' });
  });
});

describe('Next.js Pages Router and stack detection', () => {
  let root: string | undefined;
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
  });

  it('maps pages/** to URLs and skips _app, api and dynamic markers', async () => {
    root = await project({
      'pages/index.tsx': 'export default () => null',
      'pages/_app.tsx': 'export default () => null',
      'pages/api/users.ts': 'export default () => null',
      'pages/blog/[slug].tsx': 'export default () => null',
      'pages/settings.tsx': 'export default () => null',
    });
    const routes = await discoverNextjs(root);
    expect(get(routes)).toEqual([
      ['/', '/', 'nextjs'],
      ['/blog/[slug]', '/blog/[slug]', 'nextjs'],
      ['/settings', '/settings', 'nextjs'],
    ]);
    expect(routes.find((r) => r.path === '/blog/[slug]')?.status).toBe('NEEDS_FIXTURE');
  });

  it('auto-detects next, laravel, openapi and node from project files', async () => {
    root = await project({ 'package.json': JSON.stringify({ dependencies: { next: '15.0.0' } }) });
    expect(await detectStack(root)).toEqual({
      stack: 'nextjs',
      evidence: 'package.json depends on next',
    });
    await rm(root, { recursive: true, force: true });

    root = await project({
      artisan: '#!/usr/bin/env php',
      'composer.json': JSON.stringify({ require: { 'laravel/framework': '^11.0' } }),
    });
    expect((await detectStack(root))?.stack).toBe('laravel');
    await rm(root, { recursive: true, force: true });

    root = await project({
      'public/openapi.json': JSON.stringify({ paths: { '/x': { get: { summary: 'X' } } } }),
    });
    expect((await detectStack(root))?.stack).toBe('openapi');
    await rm(root, { recursive: true, force: true });

    root = await project({
      'package.json': JSON.stringify({ dependencies: { express: '5.0.0' } }),
      'server.ts': `import express from 'express'; const app = express(); app.get('/orders', () => {});`,
    });
    expect((await detectStack(root))?.stack).toBe('node');
    await rm(root, { recursive: true, force: true });

    root = await project({ 'README.md': 'no framework' });
    expect(await detectStack(root)).toBeNull();
    const routes = await runDiscovery('node', root, async () => true);
    expect(routes).toEqual([]);
  });
});
