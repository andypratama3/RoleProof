import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import type { z } from 'zod';
import { ConfigError } from '../shared/errors.ts';
import { join, resolve } from 'node:path';
import { loadEnv } from './env.ts';
import { configSchema, policySchema, type Config, type Policy } from './schema.ts';
import { validateProject } from './validator.ts';

async function loadYaml<T>(file: string, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new ConfigError(`Cannot read YAML: ${(error as Error).message.split('\n', 1)[0]}`, file);
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new ConfigError(`Invalid ${file}:\n${lines.join('\n')}`, file);
  }
  return result.data;
}

export function loadConfigFile(file: string): Promise<Config> {
  return loadYaml(file, configSchema);
}

export function loadPolicyFile(file: string): Promise<Policy> {
  return loadYaml(file, policySchema);
}

export const CONFIG_FILE = 'roleproof.config.yaml';
export const POLICY_FILE = 'roleproof.policy.yaml';

export interface Project {
  root: string;
  configPath: string;
  policyPath: string;
  config: Config;
  policy: Policy;
  env: Record<string, string | undefined>;
  warnings: string[];
}

export interface ProjectPaths {
  root?: string;
  config?: string;
  policy?: string;
}

/** Loads config + policy + `.env.roleproof` from a project root and runs cross-file checks. */
export async function loadProject(paths: ProjectPaths = {}): Promise<Project> {
  const root = resolve(paths.root ?? process.cwd());
  const configPath = resolve(root, paths.config ?? CONFIG_FILE);
  const policyPath = resolve(root, paths.policy ?? POLICY_FILE);
  const config = await loadConfigFile(configPath);
  const policy = await loadPolicyFile(policyPath);
  const { warnings } = validateProject(config, policy);
  return { root, configPath, policyPath, config, policy, env: await loadEnv(root), warnings };
}

export function approvalPathFor(root: string): string {
  return join(root, '.roleproof', 'approval.json');
}
