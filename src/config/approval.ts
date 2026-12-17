import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import type { Readable, Writable } from 'node:stream';
import { z } from 'zod';
import { STATE_DIR } from '../shared/constants.ts';
import { ApprovalDeclinedError, SecurityError } from '../shared/errors.ts';
import { writePrivateFileAtomic } from '../shared/secure-fs.ts';
import type { PolicyStatus } from '../shared/types.ts';
import type { Actor, Policy } from './schema.ts';

export const approvalRecordSchema = z.strictObject({
  policyHash: z.string().regex(/^[0-9a-f]{64}$/),
  timestamp: z.iso.datetime(),
  cellCount: z.int().nonnegative(),
});
export type ApprovalRecord = z.infer<typeof approvalRecordSchema>;

/** Deterministic JSON: object keys sorted at every level. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Requirements 2.15-2.16: SHA-256 over routes, expectations, evidence, actors, roles and target origin.
 * Route and actor order do not matter; any change to their content does.
 */
export function computePolicyHash(
  policy: Policy,
  actors: readonly Actor[],
  targetOrigin: string,
): string {
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const normalized = {
    target: new URL(targetOrigin).origin,
    actors: actors.map((a) => ({ id: a.id, role: a.role })).sort(byId),
    routes: [...policy.routes].sort(byId),
  };
  return createHash('sha256').update(canonical(normalized), 'utf8').digest('hex');
}

export function cellCount(policy: Policy, actors: readonly Actor[]): number {
  return policy.routes.length * actors.length;
}

export interface ApprovalIO {
  input: Readable & { isTTY?: boolean };
  output: Writable & { isTTY?: boolean };
  now?: () => Date;
}

/** Requirements 1.6-1.7, 2.18: interactive approval only; non-TTY is refused. */
export async function approvePolicy(
  policy: Policy,
  actors: readonly Actor[],
  targetOrigin: string,
  approvalPath: string = join(STATE_DIR, 'approval.json'),
  io: ApprovalIO = { input: process.stdin, output: process.stdout },
): Promise<ApprovalRecord> {
  if (!io.input.isTTY || !io.output.isTTY) {
    throw new SecurityError('Policy approval requires an interactive terminal', 'NON_INTERACTIVE');
  }
  const policyHash = computePolicyHash(policy, actors, targetOrigin);
  const cells = cellCount(policy, actors);
  const summary = { allow: 0, deny: 0 };
  for (const route of policy.routes) {
    for (const expectation of Object.values(route.expect)) summary[expectation]++;
  }
  io.output.write(
    [
      '',
      '=== POLICY APPROVAL ===',
      `Target: ${new URL(targetOrigin).origin}`,
      `Routes: ${policy.routes.length}`,
      `Actors: ${actors.length}`,
      `Total cells: ${cells}`,
      `Expected access: ${summary.allow} allow, ${summary.deny} deny`,
      `Policy hash: ${policyHash}`,
      '',
    ].join('\n'),
  );

  const rl = createInterface({ input: io.input, output: io.output, terminal: false });
  const answer = await rl.question('Approve this policy? (yes/no): ');
  rl.close();
  if (answer.trim().toLowerCase() !== 'yes') throw new ApprovalDeclinedError();

  const record: ApprovalRecord = {
    policyHash,
    timestamp: (io.now?.() ?? new Date()).toISOString(),
    cellCount: cells,
  };
  await writePrivateFileAtomic(approvalPath, `${JSON.stringify(record, null, 2)}\n`);
  io.output.write('Policy approved.\n');
  return record;
}

/** Returns null when the record is missing or malformed. */
export async function loadApproval(
  approvalPath: string = join(STATE_DIR, 'approval.json'),
): Promise<ApprovalRecord | null> {
  try {
    const parsed = approvalRecordSchema.safeParse(JSON.parse(await readFile(approvalPath, 'utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Requirement 2.17: any change to the hashed content voids the approval. */
export function policyStatusFor(
  currentHash: string,
  approval: ApprovalRecord | null,
): PolicyStatus {
  return approval?.policyHash === currentHash ? 'approved' : 'preliminary';
}
