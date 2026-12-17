import { describe, expect, it } from 'vitest';
import { configSchema, policySchema } from '../../src/config/schema.ts';
import { assertLoopbackTarget, type Resolver } from '../../src/shared/loopback.ts';
import { SecurityError } from '../../src/shared/errors.ts';

function config(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    product: 'KelasKu',
    target: { baseUrl: 'http://localhost:3000', stack: 'express', environment: 'local' },
    login: {
      path: '/login',
      usernameSelector: '#u',
      passwordSelector: '#p',
      submitSelector: 'button',
      timeoutMs: 5000,
    },
    actors: [
      {
        id: 'guru',
        role: 'guru',
        auth: 'form',
        usernameEnv: 'RP_GURU_USER',
        passwordEnv: 'RP_GURU_PASS',
        identity: { path: '/me', text: 'Guru' },
      },
    ],
    network: { assetHosts: [], readOnlyPosts: [] },
    access: { loginPaths: ['/login'], denyTexts: ['Akses ditolak'] },
    execution: { concurrency: 2, navigationTimeoutMs: 10000, settleMs: 0 },
    report: { language: 'id', maskSelectors: [] },
    ...overrides,
  };
}

function issues(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) {
  return result.error?.issues.map((i) => `${i.path.join('.')}: ${i.message}`) ?? [];
}

describe('configSchema', () => {
  it('accepts a valid config', () => {
    expect(configSchema.safeParse(config()).success).toBe(true);
  });

  it.each([
    'http://127.0.0.1:8000',
    'http://[::1]:3000',
    'https://app.localhost',
    'http://kelasku.test',
  ])('accepts loopback target %s', (baseUrl) => {
    const r = configSchema.safeParse(
      config({ target: { baseUrl, stack: 'generic', environment: 'local' } }),
    );
    expect(r.success).toBe(true);
  });

  it.each([
    'http://example.com',
    'http://10.0.0.5',
    'http://localhost.evil.com',
    'http://user:pw@localhost:3000',
    'ftp://localhost',
    'file:///etc/passwd',
  ])('rejects non-loopback or unsafe target %s', (baseUrl) => {
    const r = configSchema.safeParse(
      config({ target: { baseUrl, stack: 'generic', environment: 'local' } }),
    );
    expect(r.success).toBe(false);
  });

  it('reports the location of unknown fields', () => {
    const r = configSchema.safeParse(
      config({ execution: { concurrency: 1, navigationTimeoutMs: 1, settleMs: 0, extra: 1 } }),
    );
    expect(issues(r).join('\n')).toMatch(/^execution: .*extra/m);
  });

  it('rejects a literal password on an actor', () => {
    const actor = { ...config().actors[0], password: 'rahasia123' };
    const r = configSchema.safeParse(config({ actors: [actor] }));
    expect(issues(r)).toContain(
      'actors.0.password: Literal password is not allowed; use passwordEnv',
    );
    expect(JSON.stringify(r.error)).not.toContain('rahasia123');
  });

  it('rejects a password value placed in passwordEnv', () => {
    const actor = { ...config().actors[0], passwordEnv: 'rahasia123!' };
    expect(configSchema.safeParse(config({ actors: [actor] })).success).toBe(false);
  });

  it('requires env names for form auth', () => {
    const actor = { ...config().actors[0], passwordEnv: undefined };
    expect(issues(configSchema.safeParse(config({ actors: [actor] })))).toContain(
      'actors.0.auth: Form auth requires usernameEnv and passwordEnv',
    );
  });

  it('allows a guest without identity but requires identity for form auth', () => {
    const guest = { id: 'tamu', role: 'guest', auth: 'none' };
    expect(configSchema.safeParse(config({ actors: [guest] })).success).toBe(true);
    const noIdentity = { ...config().actors[0], identity: undefined };
    expect(issues(configSchema.safeParse(config({ actors: [noIdentity] })))).toContain(
      'actors.0.identity: Form auth requires identity (path + text) to verify the session',
    );
  });

  it('requires at least one actor and unique actor ids', () => {
    expect(configSchema.safeParse(config({ actors: [] })).success).toBe(false);
    const a = config().actors[0];
    expect(issues(configSchema.safeParse(config({ actors: [a, a] })))).toContain(
      'actors.1.id: Duplicate id "guru"',
    );
  });
});

describe('policySchema', () => {
  const route = {
    id: 'rapor-a',
    name: 'Rapor A',
    path: '/rapor/1',
    kind: 'object',
    owner: 'siswa_a',
    source: 'manual',
    evidence: { marker: 'Rapor', canary: 'CNRY-A' },
    expect: { siswa_a: 'allow', siswa_b: 'deny' },
  };

  it('accepts a valid policy', () => {
    expect(policySchema.safeParse({ version: 1, routes: [route] }).success).toBe(true);
  });

  it('requires marker or canary on protected routes only', () => {
    const bare = { ...route, evidence: {} };
    expect(issues(policySchema.safeParse({ version: 1, routes: [bare] }))).toContain(
      'routes.0.evidence: Protected route requires marker or canary',
    );
    expect(
      policySchema.safeParse({ version: 1, routes: [{ ...bare, kind: 'public' }] }).success,
    ).toBe(true);
  });

  it('rejects unknown expectation values, unknown fields and duplicate ids', () => {
    expect(
      policySchema.safeParse({ version: 1, routes: [{ ...route, expect: { a: 'maybe' } }] })
        .success,
    ).toBe(false);
    expect(
      policySchema.safeParse({ version: 1, routes: [{ ...route, extra: true }] }).success,
    ).toBe(false);
    expect(policySchema.safeParse({ version: 1, routes: [route, route] }).success).toBe(false);
  });
});

describe('assertLoopbackTarget (DNS)', () => {
  const resolveTo =
    (...addresses: string[]): Resolver =>
    async () =>
      addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));

  it('accepts names resolving only to loopback', async () => {
    await expect(
      assertLoopbackTarget('http://kelasku.test:8000', resolveTo('127.0.0.1', '::1')),
    ).resolves.toBeInstanceOf(URL);
    await expect(
      assertLoopbackTarget('http://a.test', resolveTo('::ffff:127.0.0.2')),
    ).resolves.toBeInstanceOf(URL);
  });

  it('skips DNS for literal loopback IPs', async () => {
    const never: Resolver = () => Promise.reject(new Error('should not resolve'));
    await expect(assertLoopbackTarget('http://127.0.0.1:3000', never)).resolves.toBeInstanceOf(URL);
    await expect(assertLoopbackTarget('http://[::1]:3000', never)).resolves.toBeInstanceOf(URL);
  });

  it.each([
    [
      'any non-loopback address',
      resolveTo('127.0.0.1', '93.184.216.34'),
      'TARGET_DNS_NOT_LOOPBACK',
    ],
    ['empty answer', resolveTo(), 'TARGET_DNS_NOT_LOOPBACK'],
    [
      'lookup failure',
      (() => Promise.reject(new Error('ENOTFOUND'))) as Resolver,
      'TARGET_DNS_FAILED',
    ],
  ])('rejects *.test with %s', async (_label, resolver, rule) => {
    await expect(assertLoopbackTarget('http://evil.test', resolver)).rejects.toMatchObject({
      rule,
    });
  });

  it.each([
    ['not a url', 'TARGET_INVALID_URL'],
    ['javascript:alert(1)', 'TARGET_SCHEME'],
    ['http://u:p@localhost', 'TARGET_CREDENTIALS'],
    ['http://127.1.example.com', 'TARGET_NOT_LOOPBACK'],
    ['http://192.168.1.1', 'TARGET_NOT_LOOPBACK'],
  ])('rejects %s', async (raw, rule) => {
    const err = await assertLoopbackTarget(raw, resolveTo('127.0.0.1')).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SecurityError);
    expect(err).toMatchObject({ rule });
  });
});
