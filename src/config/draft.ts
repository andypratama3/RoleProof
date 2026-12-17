import { randomBytes } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
import { stringify } from 'yaml';
import { approvalPathFor } from './loader.ts';
import { policySchema, type Config, type Policy } from './schema.ts';
import { validateProject } from './validator.ts';

/**
 * Saves a policy draft (MCP `roleproof_write_draft`, UI policy editor). Validates schema and
 * cross-file rules first, writes atomically, then deletes the approval record: a draft is never
 * approved (Req 9.4-9.5, F43).
 */
export async function savePolicyDraft(
  root: string,
  policyPath: string,
  config: Config,
  policy: unknown,
): Promise<{ policy: Policy; warnings: string[] }> {
  const parsed = policySchema.parse(policy);
  const { warnings } = validateProject(config, parsed);
  const temp = `${policyPath}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temp, stringify(parsed));
    await rename(temp, policyPath);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
  await rm(approvalPathFor(root), { force: true });
  return { policy: parsed, warnings };
}
