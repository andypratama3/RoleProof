import type { EvidenceChannel, Outcome, PolicyStatus, RunCell, Verdict } from '../types';

/** What a cell shows: its outcome, or PENDING while a live run (or a replay) has not reached it. */
export type CellStatus = Outcome | 'PENDING';

/**
 * Contract: a cell is pending when it has no verdict yet, still says NOT_TESTED and results can still
 * arrive (a live run in progress, or a replay that has not revealed it).
 */
export function cellStatus(cell: RunCell, inProgress: boolean): CellStatus {
  return inProgress && cell.verdict === null && cell.reasonCode === 'NOT_TESTED'
    ? 'PENDING'
    : cell.outcome;
}

export const STATUS_LABEL: Record<CellStatus, string> = {
  LEAK: 'LEAK',
  BLOCKED: 'BLOCKED',
  REVIEW: 'REVIEW',
  OK: 'OK',
  NOT_TESTED: 'NOT TESTED',
  PENDING: 'Waiting',
};

/** Findings first. */
export const OUTCOME_ORDER: readonly Outcome[] = ['LEAK', 'BLOCKED', 'REVIEW', 'OK', 'NOT_TESTED'];

/**
 * Same rule as labelOutcome() in src/engine/verdict.ts: under a preliminary policy every result is
 * labelled PRELIMINARY, because LEAK and BLOCKED are not proven without an approved policy.
 */
export function statusLabel(status: CellStatus, policyStatus: PolicyStatus): string {
  const label = STATUS_LABEL[status];
  return policyStatus === 'preliminary' && status !== 'PENDING' ? `${label} (PRELIMINARY)` : label;
}

export function countStatuses(
  cells: readonly RunCell[],
  inProgress: boolean,
): Record<CellStatus, number> {
  const counts: Record<CellStatus, number> = {
    LEAK: 0,
    BLOCKED: 0,
    REVIEW: 0,
    OK: 0,
    NOT_TESTED: 0,
    PENDING: 0,
  };
  for (const cell of cells) counts[cellStatus(cell, inProgress)] += 1;
  return counts;
}

/** Cells with a verdict, i.e. cells the runner actually tested. */
export function testedCount(cells: readonly RunCell[]): number {
  let tested = 0;
  for (const cell of cells) if (cell.verdict !== null) tested += 1;
  return tested;
}

const REASON_TEXT: Partial<Record<string, string>> = {
  SESSION_INVALID: "The actor's login session was not valid, so this result cannot be trusted.",
  CANARY_EXPOSED:
    "The route's canary value appeared in the page or in a network response: the data was exposed.",
  TARGET_ERROR: 'The target timed out, refused the connection or answered with a 5xx error.',
  BODY_INCOMPLETE:
    'A response was too large or could not be read, so the search for the canary is incomplete.',
  GUARD_BLOCKED:
    "RoleProof's network guard blocked an important request and the marker was not visible.",
  HTTP_DENIED: 'The page answered 401 or 403: access was refused.',
  LOGIN_REDIRECT: 'The browser ended on the login page: access was refused.',
  MARKER_CONFLICT: 'The marker and the deny text were both visible, so the page is ambiguous.',
  DENY_TEXT: 'The page showed the configured deny text: access was refused.',
  NOT_FOUND: 'The page answered 404. That can mean hidden or simply missing, so it needs review.',
  MARKER_VISIBLE: "The page loaded (2xx) and the route's marker was visible: access was granted.",
  CANARY_MISSING:
    'The marker was visible but the expected canary was not found, so ownership is not proven.',
  NO_EVIDENCE: 'No marker, deny text or canary was observed, so no rule could decide.',
  BASELINE_UNPROVEN:
    'No actor reached this route with ALLOW, so this DENY may come from a broken page instead of access control.',
  NOT_TESTED: 'This cell was not tested.',
  NO_EXPECTATION: 'The policy has no allow or deny expectation for this actor on this route.',
  RISKY_PATH:
    'Skipped on purpose: the path looks like it could change data, for example delete or logout.',
  CANCELLED: 'The run was cancelled before this cell was tested.',
};

export interface ReasonPart {
  code: string;
  text: string;
}

/** Splits e.g. "HTTP_DENIED+BASELINE_UNPROVEN" into its codes, each with a one-line explanation. */
export function explainReason(reasonCode: string): ReasonPart[] {
  return reasonCode.split('+').map((code) => ({
    code,
    text: REASON_TEXT[code] ?? 'No description is available for this reason code.',
  }));
}

export const VERDICT_TEXT: Record<Verdict, string> = {
  ALLOW: 'the actor could open it',
  DENY: 'the actor was refused',
  INCONCLUSIVE: 'the evidence does not decide',
  ERROR: 'the target failed',
};

export const CHANNEL_TEXT: Record<EvidenceChannel, string> = {
  dom: 'Page content (DOM)',
  network: 'Network response',
  none: 'None',
};
