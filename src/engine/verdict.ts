import type { Expectation, Route } from '../config/schema.ts';
import {
  BASELINE_UNPROVEN_SUFFIX,
  type EvidenceChannel,
  type Observation,
  type Outcome,
  type PolicyStatus,
  type ReasonCode,
  type RunCell,
  type Verdict,
} from '../shared/types.ts';

/**
 * Pure verdict engine (Requirement 5). No browser, no file I/O, no LLM, no clock.
 */

export interface VerdictResult {
  verdict: Verdict;
  outcome: Outcome;
  reasonCode: ReasonCode;
  evidenceChannel: EvidenceChannel;
}

/** Config values the rules depend on; passed in so the function stays pure. */
export interface VerdictContext {
  loginPaths: readonly string[];
}

/** Requirements 5.21-5.25. */
export function mapOutcome(verdict: Verdict, expected: Expectation): Outcome {
  switch (verdict) {
    case 'ALLOW':
      return expected === 'allow' ? 'OK' : 'LEAK';
    case 'DENY':
      return expected === 'deny' ? 'OK' : 'BLOCKED';
    case 'INCONCLUSIVE':
    case 'ERROR':
      return 'REVIEW';
  }
}

function result(
  verdict: Verdict,
  expected: Expectation,
  reasonCode: ReasonCode,
  evidenceChannel: EvidenceChannel,
): VerdictResult {
  return { verdict, outcome: mapOutcome(verdict, expected), reasonCode, evidenceChannel };
}

function isLoginPath(finalUrl: string, loginPaths: readonly string[]): boolean {
  let pathname: string;
  try {
    pathname = new URL(finalUrl).pathname;
  } catch {
    return false;
  }
  return loginPaths.includes(pathname);
}

/** The 13 rules, evaluated strictly in priority order (Requirement 5.4). */
export function computeVerdict(
  observation: Observation,
  route: Pick<Route, 'evidence'>,
  expected: Expectation,
  context: VerdictContext,
): VerdictResult {
  const o = observation;
  const status = o.documentStatus;
  const canaryRequired = route.evidence.canary !== undefined;

  // Rule 1
  if (!o.sessionValid) return result('INCONCLUSIVE', expected, 'SESSION_INVALID', 'none');

  // Rule 2: canary beats every other signal
  if (o.canaryInDom || o.canaryInNetwork) {
    return result('ALLOW', expected, 'CANARY_EXPOSED', o.canaryInDom ? 'dom' : 'network');
  }

  // Rule 3: 5xx, timeout, connection failure
  if (o.errorMessage !== null || status === null || (status >= 500 && status < 600)) {
    return result('ERROR', expected, 'TARGET_ERROR', 'none');
  }

  // Rule 4
  if (o.bodyInspection === 'incomplete' && canaryRequired) {
    return result('INCONCLUSIVE', expected, 'BODY_INCOMPLETE', 'none');
  }

  // Rule 5
  if (!o.markerVisible && o.blockedRequests.some((r) => r.critical)) {
    return result('INCONCLUSIVE', expected, 'GUARD_BLOCKED', 'none');
  }

  // Rule 6
  if (status === 401 || status === 403) return result('DENY', expected, 'HTTP_DENIED', 'none');

  // Rule 7
  if (o.finalUrl !== null && isLoginPath(o.finalUrl, context.loginPaths)) {
    return result('DENY', expected, 'LOGIN_REDIRECT', 'none');
  }

  // Rule 8
  if (o.markerVisible && o.denyTextVisible) {
    return result('INCONCLUSIVE', expected, 'MARKER_CONFLICT', 'none');
  }

  // Rule 9
  if (o.denyTextVisible) return result('DENY', expected, 'DENY_TEXT', 'dom');

  // Rule 10
  if (status === 404) return result('INCONCLUSIVE', expected, 'NOT_FOUND', 'none');

  // Rules 11-12: rule 2 already guarantees the canary was not observed here.
  if (status >= 200 && status < 300 && o.markerVisible) {
    return canaryRequired
      ? result('INCONCLUSIVE', expected, 'CANARY_MISSING', 'none')
      : result('ALLOW', expected, 'MARKER_VISIBLE', 'dom');
  }

  // Rule 13
  return result('INCONCLUSIVE', expected, 'NO_EVIDENCE', 'none');
}

/**
 * Positive control (Requirements 5.26-5.28): a correct DENY only counts when the
 * same route produced at least one ALLOW. Idempotent: only OK cells are rewritten.
 */
export function applyPositiveControl(cells: readonly RunCell[]): RunCell[] {
  const routesWithAllow = new Set<string>();
  for (const cell of cells) {
    if (cell.verdict === 'ALLOW') routesWithAllow.add(cell.routeId);
  }
  return cells.map((cell) =>
    cell.verdict === 'DENY' &&
    cell.expected === 'deny' &&
    cell.outcome === 'OK' &&
    !routesWithAllow.has(cell.routeId)
      ? { ...cell, outcome: 'REVIEW', reasonCode: `${cell.reasonCode}${BASELINE_UNPROVEN_SUFFIX}` }
      : cell,
  );
}

/** Requirement 5.30: LEAK/BLOCKED are proven findings only under an approved policy. */
export function isProvenFinding(outcome: Outcome, policyStatus: PolicyStatus): boolean {
  return policyStatus === 'approved' && (outcome === 'LEAK' || outcome === 'BLOCKED');
}

/** Requirement 5.29: every result under a preliminary policy carries the PRELIMINARY label. */
export function labelOutcome(outcome: Outcome, policyStatus: PolicyStatus): string {
  return policyStatus === 'preliminary' ? `${outcome} (PRELIMINARY)` : outcome;
}
