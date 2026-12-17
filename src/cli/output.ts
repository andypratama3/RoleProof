import type { RunFile } from '../shared/types.ts';

/** Requirement 1.16: with --json, stdout carries exactly one JSON document; logs go to stderr. */
export interface Output {
  json: boolean;
  log(message: string): void;
  result(text: string, data: unknown): void;
}

export function createOutput(json = false): Output {
  return {
    json,
    log: (message) => process.stderr.write(`${message}\n`),
    result: (text, data) =>
      process.stdout.write(json ? `${JSON.stringify(data, null, 2)}\n` : `${text}\n`),
  };
}

export function summarizeRun(run: RunFile, runDir: string) {
  const counts = { OK: 0, LEAK: 0, BLOCKED: 0, REVIEW: 0, NOT_TESTED: 0 };
  for (const cell of run.cells) counts[cell.outcome]++;
  const label = run.policyStatus === 'preliminary' ? ' [PRELIMINARY]' : '';
  return {
    data: { runId: run.runId, runDir, state: run.state, policyStatus: run.policyStatus, counts },
    text: `${run.product} — run ${run.runId} (${run.state})${label}
  ${counts.OK} OK, ${counts.LEAK} LEAK, ${counts.BLOCKED} BLOCKED, ${counts.REVIEW} REVIEW, ${counts.NOT_TESTED} NOT_TESTED
  ${runDir}/run.json`,
  };
}
