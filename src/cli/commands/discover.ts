import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { savePolicyDraft } from '../../config/draft.ts';
import { loadConfigFile, loadPolicyFile, CONFIG_FILE, POLICY_FILE } from '../../config/loader.ts';
import type { Policy } from '../../config/schema.ts';
import { detectStack, runDiscovery, type DetectedStack } from '../../discovery/detect.ts';
import { draftPolicy } from '../../discovery/draft.ts';
import { parseManualRoutes } from '../../discovery/manual.ts';
import type { DiscoveredRoute } from '../../discovery/types.ts';
import { ValidationError } from '../../shared/errors.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';
import { createOutput } from '../output.ts';
import { askYes } from '../tty.ts';

export type Stack = DetectedStack | 'manual' | 'auto';

export interface DiscoveryResult {
  stack: Exclude<Stack, 'auto'>;
  /** How the stack was chosen; null for an explicit `--stack`. */
  evidence: string | null;
  routes: DiscoveredRoute[];
}

/**
 * Resolves the stack and returns candidate routes. `auto` inspects the project (package.json,
 * composer.json, router folders, OpenAPI/Swagger document); an explicit stack runs its adapter
 * directly. Nothing about the target is predefined here: every path comes from the project.
 */
export async function discoverWithEvidence(
  stack: Stack,
  root: string,
  file?: string | undefined,
  confirm = askYes,
): Promise<DiscoveryResult> {
  if (stack === 'manual') {
    if (!file)
      throw new ValidationError('--file <routes.yaml> is required for --stack manual', 'file');
    return {
      stack: 'manual',
      evidence: null,
      routes: parseManualRoutes(await readFile(resolve(root, file), 'utf8')),
    };
  }
  if (stack === 'auto') {
    const detected = await detectStack(root);
    if (detected === null) {
      throw new ValidationError(
        'Could not detect a supported stack: no next dependency or pages/app folder, no Laravel composer.json, no OpenAPI/Swagger document, no Node router package with routes. Pass --stack manual --file routes.yaml to list routes by hand.',
        'stack',
        stack,
      );
    }
    return {
      stack: detected.stack,
      evidence: detected.evidence,
      routes: await runDiscovery(detected.stack, root, confirm),
    };
  }
  if (stack === 'openapi' || stack === 'node') {
    return { stack, evidence: null, routes: await runDiscovery(stack, root, confirm) };
  }
  return { stack, evidence: null, routes: await runDiscovery(stack, root, confirm) };
}

export async function discoverRoutes(
  stack: Stack,
  root: string,
  file?: string | undefined,
  confirm = askYes,
): Promise<DiscoveredRoute[]> {
  return (await discoverWithEvidence(stack, root, file, confirm)).routes;
}

/** F07: list candidate routes; `--write` merges them into the policy (which voids approval). */
export async function discoverCommand(options: {
  cwd?: string;
  stack?: string;
  file?: string;
  write?: boolean;
  json?: boolean;
}): Promise<ExitCode> {
  const out = createOutput(options.json);
  const stack = options.stack;
  if (
    stack !== 'auto' &&
    stack !== 'laravel' &&
    stack !== 'nextjs' &&
    stack !== 'node' &&
    stack !== 'openapi' &&
    stack !== 'manual'
  ) {
    throw new ValidationError(
      '--stack must be auto, laravel, nextjs, node, openapi or manual',
      'stack',
      stack,
    );
  }
  const root = resolve(options.cwd ?? process.cwd());
  const { stack: used, evidence, routes } = await discoverWithEvidence(stack, root, options.file);
  const lines = routes.map(
    (r) => `  ${r.status.padEnd(14)} ${r.path}${r.note ? `  (${r.note})` : ''}`,
  );
  if (evidence !== null) lines.unshift(`  Detected ${used}: ${evidence}`);
  let written: string | null = null;
  if (options.write) {
    const config = await loadConfigFile(resolve(root, CONFIG_FILE));
    const policyPath = resolve(root, POLICY_FILE);
    // A missing policy is a fresh draft; an unreadable one must not be silently overwritten.
    const existing: Policy | undefined = await access(policyPath).then(
      () => loadPolicyFile(policyPath),
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined;
        throw error;
      },
    );
    const policy = draftPolicy(
      routes,
      config.actors.map((a) => a.id),
      existing,
    );
    await savePolicyDraft(root, policyPath, config, policy);
    written = policyPath;
    lines.push(
      `Draft written to ${policyPath}. New routes default to deny for every actor: edit, then run \`roleproof approve\`.`,
    );
  }
  out.result(
    [
      `Discovered ${routes.length} route(s) (${used}${evidence ? `: ${evidence}` : ''}):`,
      ...lines,
    ].join('\n'),
    {
      stack: used,
      detectedBy: evidence,
      routes,
      written,
    },
  );
  return EXIT.OK;
}
