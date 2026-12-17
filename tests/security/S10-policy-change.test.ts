import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  approvePolicy,
  computePolicyHash,
  loadApproval,
  policyStatusFor,
} from '../../src/config/approval.ts';
import { loadPolicyFile } from '../../src/config/loader.ts';
import type { Policy, Route } from '../../src/config/schema.ts';
import { loadDemoConfig } from '../../src/cli/commands/demo.ts';
import { exitCodeForRun } from '../../src/cli/exit-codes.ts';

const route = (p: Policy, i: number): Route => p.routes[i] as Route;

function tty(answer: string) {
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const output = Object.assign(new PassThrough(), { isTTY: true });
  output.resume();
  setImmediate(() => input.end(`${answer}\n`));
  return { input, output, now: () => new Date('2026-12-16T00:00:00.000Z') };
}

describe('S10: policy change after approval', () => {
  let dir: string;
  let policy: Policy;
  let config: Awaited<ReturnType<typeof loadDemoConfig>>;
  const approvalPath = () => join(dir, '.roleproof', 'approval.json');

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rp-s10-'));
    config = await loadDemoConfig('vulnerable');
    policy = await loadPolicyFile('demo/fixtures/roleproof.policy.yaml');
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('the shipped demo approvals match the shipped demo policy', async () => {
    for (const mode of ['vulnerable', 'fixed'] as const) {
      const c = await loadDemoConfig(mode);
      const approval = await loadApproval(`demo/fixtures/approval.${mode}.json`);
      expect(policyStatusFor(computePolicyHash(policy, c.actors, c.target.baseUrl), approval)).toBe(
        'approved',
      );
    }
  });

  it('refuses approval without a TTY', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    await expect(
      approvePolicy(policy, config.actors, config.target.baseUrl, approvalPath(), {
        input,
        output,
      }),
    ).rejects.toMatchObject({
      rule: 'NON_INTERACTIVE',
    });
  });

  it('refuses anything but "yes"', async () => {
    await expect(
      approvePolicy(policy, config.actors, config.target.baseUrl, approvalPath(), tty('y')),
    ).rejects.toThrow('not approved');
  });

  it('stores the approval 0600 inside a 0700 directory', async () => {
    const record = await approvePolicy(
      policy,
      config.actors,
      config.target.baseUrl,
      approvalPath(),
      tty('yes'),
    );
    expect(record.cellCount).toBe(50);
    expect(JSON.parse(await readFile(approvalPath(), 'utf8'))).toEqual(record);
    if (process.platform !== 'win32') {
      expect((await stat(approvalPath())).mode & 0o777).toBe(0o600);
      expect((await stat(join(dir, '.roleproof'))).mode & 0o777).toBe(0o700);
    }
  });

  it.each([
    [
      'expectation',
      (p: Policy) => {
        route(p, 0).expect.tamu = 'deny';
      },
    ],
    [
      'evidence',
      (p: Policy) => {
        route(p, 1).evidence.marker = 'Other';
      },
    ],
    [
      'path',
      (p: Policy) => {
        route(p, 2).path = '/nilai-baru';
      },
    ],
    [
      'new route',
      (p: Policy) => {
        p.routes.push({ ...route(p, 0), id: 'extra' });
      },
    ],
  ])('changing the %s makes the policy PRELIMINARY', async (_label, mutate) => {
    const approval = await loadApproval(approvalPath());
    const changed = structuredClone(policy);
    mutate(changed);
    expect(
      policyStatusFor(computePolicyHash(policy, config.actors, config.target.baseUrl), approval),
    ).toBe('approved');
    expect(
      policyStatusFor(computePolicyHash(changed, config.actors, config.target.baseUrl), approval),
    ).toBe('preliminary');
  });

  it('changing an actor role or the target origin also voids the approval', async () => {
    const approval = await loadApproval(approvalPath());
    const actors = config.actors.map((a) => (a.id === 'guru' ? { ...a, role: 'admin' } : a));
    expect(
      policyStatusFor(computePolicyHash(policy, actors, config.target.baseUrl), approval),
    ).toBe('preliminary');
    expect(
      policyStatusFor(computePolicyHash(policy, config.actors, 'http://127.0.0.1:9999'), approval),
    ).toBe('preliminary');
  });

  it('route order does not change the hash', () => {
    const reversed = { ...policy, routes: [...policy.routes].reverse() };
    expect(computePolicyHash(reversed, config.actors, config.target.baseUrl)).toBe(
      computePolicyHash(policy, config.actors, config.target.baseUrl),
    );
  });

  it('a preliminary run never exits 1 even with LEAK cells', () => {
    const cells = [{ outcome: 'LEAK' }] as Parameters<typeof exitCodeForRun>[0]['cells'];
    expect(exitCodeForRun({ state: 'completed', policyStatus: 'preliminary', cells })).toBe(2);
    expect(exitCodeForRun({ state: 'completed', policyStatus: 'approved', cells })).toBe(1);
  });
});
