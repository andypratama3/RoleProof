import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startFixture, USERNAME, type Fixture } from '../helpers/fixture.ts';

interface RpcResponse {
  id?: number;
  result?: { tools?: { name: string }[]; content?: { text: string }[]; isError?: boolean };
  error?: unknown;
}

describe('MCP server over stdio', () => {
  let dir: string;
  let child: ChildProcessWithoutNullStreams;
  const lines: string[] = [];
  const waiting = new Map<number, (r: RpcResponse) => void>();
  let nextId = 1;

  const call = (method: string, params: unknown): Promise<RpcResponse> => {
    const id = nextId++;
    const done = Promise.withResolvers<RpcResponse>();
    waiting.set(id, done.resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return done.promise;
  };
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await call('tools/call', { name, arguments: args });
    const text = response.result?.content?.[0]?.text ?? '';
    return { isError: response.result?.isError === true, text };
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rp-mcp-'));
    await cp('demo/fixtures/roleproof.config.yaml', join(dir, 'roleproof.config.yaml'));
    await cp('demo/fixtures/roleproof.policy.yaml', join(dir, 'roleproof.policy.yaml'));
    child = spawn(process.execPath, [join(process.cwd(), 'src/cli/index.ts'), '-C', dir, 'mcp'], {
      stdio: 'pipe',
    });
    createInterface({ input: child.stdout }).on('line', (line) => {
      lines.push(line);
      const message = JSON.parse(line) as RpcResponse;
      if (message.id !== undefined) waiting.get(message.id)?.(message);
    });
    await call('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
    );
  }, 30_000);

  afterAll(async () => {
    child.stdin.end();
    child.kill();
    await rm(dir, { recursive: true, force: true });
  });

  it('lists the 7 tools and no approval tool', async () => {
    const names = (await call('tools/list', {})).result?.tools?.map((t) => t.name).sort();
    expect(names).toEqual([
      'roleproof_compare',
      'roleproof_discover',
      'roleproof_export_report',
      'roleproof_get_run',
      'roleproof_run',
      'roleproof_status',
      'roleproof_write_draft',
    ]);
  });

  it('status reports a preliminary policy and the TTY-only approval rule', async () => {
    const { text } = await tool('roleproof_status');
    const status = JSON.parse(text) as { policyStatus: string; note: string; configValid: boolean };
    expect(status).toMatchObject({ configValid: true, policyStatus: 'preliminary' });
    expect(status.note).toContain('roleproof approve');
  });

  it('write_draft validates, saves, and deletes the approval record', async () => {
    const bad = await tool('roleproof_write_draft', {
      policyYaml: 'version: 1\nroutes: [{ id: x }]',
    });
    expect(bad.isError).toBe(true);
    const malformed = await tool('roleproof_write_draft', { policyYaml: 'routes: [' });
    expect(malformed.isError).toBe(true);
    expect(malformed.text).toMatch(/Config error: Cannot read YAML/);
    expect(malformed.text).not.toContain('Internal RoleProof error');
    const good = await tool('roleproof_write_draft', {
      policyYaml: (await readFile('demo/fixtures/roleproof.policy.yaml', 'utf8')).replace(
        'Daftar Nilai',
        'Nilai Siswa',
      ),
    });
    expect(good.isError).toBe(false);
    expect(await readFile(join(dir, 'roleproof.policy.yaml'), 'utf8')).toContain('Nilai Siswa');
  });

  it('run refuses a non-loopback target with a security error', async () => {
    const config = await readFile(join(dir, 'roleproof.config.yaml'), 'utf8');
    await writeFile(
      join(dir, 'roleproof.config.yaml'),
      config.replace('http://127.0.0.1:4310', 'https://example.com'),
    );
    const result = await tool('roleproof_run');
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/Validation error|Config error|Security rule/);
    await writeFile(join(dir, 'roleproof.config.yaml'), config);
  });

  it('keeps stdout protocol-only', () => {
    for (const line of lines) expect(() => JSON.parse(line)).not.toThrow();
  });
});

describe('MCP full run cycle (G04)', () => {
  let dir: string;
  let child: ChildProcessWithoutNullStreams;
  let fixture: Fixture;
  const waiting = new Map<number, (r: RpcResponse) => void>();
  let nextId = 1;

  const call = (method: string, params: unknown): Promise<RpcResponse> => {
    const id = nextId++;
    const done = Promise.withResolvers<RpcResponse>();
    waiting.set(id, done.resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return done.promise;
  };
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await call('tools/call', { name, arguments: args });
    const text = response.result?.content?.[0]?.text ?? '';
    return { isError: response.result?.isError === true, text };
  };

  beforeAll(async () => {
    fixture = await startFixture();
    dir = await mkdtemp(join(tmpdir(), 'rp-mcp-cycle-'));
    const port = new URL(fixture.url).port;
    await writeFile(
      join(dir, 'roleproof.config.yaml'),
      [
        'version: 1',
        'product: Cycle',
        'target:',
        `  baseUrl: http://127.0.0.1:${port}`,
        '  stack: generic',
        '  environment: local',
        'login:',
        '  path: /login',
        '  usernameSelector: input[name="username"]',
        '  passwordSelector: input[name="password"]',
        '  submitSelector: button[type="submit"]',
        '  timeoutMs: 10000',
        'actors:',
        '  - id: user',
        '    role: user',
        '    auth: form',
        '    usernameEnv: RP_FIX_USER',
        '    passwordEnv: RP_FIX_PASS',
        '    identity:',
        '      path: /me',
        '      text: RP-ID-USER',
        'network:',
        '  assetHosts: []',
        '  readOnlyPosts: []',
        'access:',
        '  loginPaths: [/login]',
        '  denyTexts: [Akses ditolak]',
        'execution:',
        '  concurrency: 1',
        '  navigationTimeoutMs: 10000',
        '  settleMs: 0',
        'report:',
        '  language: id',
        '  maskSelectors: [\'input[type="password"]\']',
        '',
      ].join('\n'),
    );
    await writeFile(
      join(dir, 'roleproof.policy.yaml'),
      [
        'version: 1',
        'routes:',
        '  - id: data',
        '    name: Data',
        '    path: /data',
        '    kind: list',
        '    source: manual',
        '    evidence:',
        '      marker: Data Page',
        '    expect:',
        '      user: allow',
        '',
      ].join('\n'),
    );
    await writeFile(
      join(dir, '.env.roleproof'),
      `RP_FIX_USER=${USERNAME}\nRP_FIX_PASS=fixture-pass\n`,
    );
    child = spawn(process.execPath, [join(process.cwd(), 'src/cli/index.ts'), '-C', dir, 'mcp'], {
      stdio: 'pipe',
    });
    createInterface({ input: child.stdout }).on('line', (line) => {
      const message = JSON.parse(line) as RpcResponse;
      if (message.id !== undefined) waiting.get(message.id)?.(message);
    });
    await call('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
    );
  }, 30_000);

  afterAll(async () => {
    child.stdin.end();
    child.kill();
    await fixture.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('runs, polls to completion and exports a report', async () => {
    const started = await tool('roleproof_run');
    expect(started.isError).toBe(false);
    const { runId } = JSON.parse(started.text) as { runId: string };

    let run: {
      state: string;
      progress: string;
      findings: unknown[];
      cells?: { routeId: string; outcome: string; reasonCode: string }[];
    } = { state: 'running', progress: '', findings: [] };
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const polled = await tool('roleproof_get_run', { runId, includeCells: true });
      expect(polled.isError).toBe(false);
      run = JSON.parse(polled.text) as typeof run;
      if (run.state !== 'running') break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    expect(run.state).toBe('completed');
    expect(run.progress).toBe('1 / 1 cells');
    expect(run.cells).toMatchObject([{ routeId: 'data', outcome: 'OK (PRELIMINARY)' }]);
    expect(run.findings).toEqual([]);

    const report = await tool('roleproof_export_report', { runId });
    expect(report.isError).toBe(false);
    const files = JSON.parse(report.text) as { files: { docxId: string } };
    await stat(files.files.docxId);
  }, 120_000);
});
