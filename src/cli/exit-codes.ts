import { ZodError } from 'zod';
import {
  ApprovalDeclinedError,
  ConfigError,
  SecurityError,
  ValidationError,
} from '../shared/errors.ts';
import type { RunFile } from '../shared/types.ts';

export const EXIT = {
  OK: 0,
  FINDINGS: 1,
  REVIEW: 2,
  CONFIG_OR_SECURITY: 3,
  INTERNAL: 4,
} as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

const PRIORITY: Record<ExitCode, number> = { 4: 5, 3: 4, 1: 3, 2: 2, 0: 1 };

/** Requirement 11.6: when several conditions apply the code with priority 4 > 3 > 1 > 2 > 0 wins. */
export function mostSevere(...codes: ExitCode[]): ExitCode {
  return codes.reduce<ExitCode>((a, b) => (PRIORITY[b] > PRIORITY[a] ? b : a), EXIT.OK);
}

/** Requirements 11.1-11.3 for a finished run. */
export function exitCodeForRun(run: Pick<RunFile, 'state' | 'policyStatus' | 'cells'>): ExitCode {
  if (run.state === 'failed') return EXIT.INTERNAL;
  const approved = run.policyStatus === 'approved';
  const findings =
    approved && run.cells.some((c) => c.outcome === 'LEAK' || c.outcome === 'BLOCKED');
  const review =
    !approved || run.state !== 'completed' || run.cells.some((c) => c.outcome !== 'OK');
  return mostSevere(findings ? EXIT.FINDINGS : EXIT.OK, review ? EXIT.REVIEW : EXIT.OK);
}

export function exitCodeForError(error: unknown): ExitCode {
  if (
    error instanceof ValidationError ||
    error instanceof SecurityError ||
    error instanceof ConfigError ||
    error instanceof ZodError
  ) {
    return EXIT.CONFIG_OR_SECURITY;
  }
  if (error instanceof ApprovalDeclinedError) return EXIT.REVIEW;
  return EXIT.INTERNAL;
}

/** Requirements 11.7-11.9: name the field/value, rule/target or file that caused the error. */
export function formatError(error: unknown): string {
  if (error instanceof ValidationError) {
    const where = error.field
      ? ` (field: ${error.field}${error.value !== undefined ? `, value: ${JSON.stringify(error.value)}` : ''})`
      : '';
    return `Validation error: ${error.message}${where}`;
  }
  if (error instanceof SecurityError) {
    return `Security rule ${error.rule} blocked${error.target ? ` ${error.target}` : ''}: ${error.message}`;
  }
  if (error instanceof ConfigError)
    return `Config error${error.file ? ` in ${error.file}` : ''}: ${error.message}`;
  if (error instanceof ZodError) {
    return `Validation error:\n${error.issues.map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n')}`;
  }
  if (error instanceof ApprovalDeclinedError) return error.message;
  return `Internal RoleProof error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`;
}
