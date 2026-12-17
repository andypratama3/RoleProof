/**
 * Mirror of the RoleProof data contract: run.json (src/shared/types.ts) and the local UI server API
 * (src/server/http.ts). The UI has its own tsconfig, so the types are copied, not imported.
 */

export type Verdict = 'ALLOW' | 'DENY' | 'INCONCLUSIVE' | 'ERROR';
export type Outcome = 'OK' | 'LEAK' | 'BLOCKED' | 'REVIEW' | 'NOT_TESTED';
export type Expectation = 'allow' | 'deny';
export type PolicyStatus = 'approved' | 'preliminary';
export type RunState = 'running' | 'completed' | 'cancelled' | 'failed';
export type RouteKind = 'list' | 'object' | 'action' | 'public';
export type EvidenceChannel = 'dom' | 'network' | 'none';
export type BodyInspection = 'complete' | 'incomplete' | 'skipped';

export interface Actor {
  id: string;
  role: string;
  /** 'none': the actor tests without logging in (guest). */
  auth: 'none' | 'form';
}

export interface RunRoute {
  id: string;
  name: string;
  path: string;
  kind: RouteKind;
}

export interface RunCell {
  routeId: string;
  actorId: string;
  /** null: the policy has no expectation (reasonCode NO_EXPECTATION). */
  expected: Expectation | null;
  /** null: not tested (yet). */
  verdict: Verdict | null;
  outcome: Outcome;
  /**
   * One of the 13 rule codes, optionally with a '+BASELINE_UNPROVEN' suffix, or NOT_TESTED,
   * NO_EXPECTATION, RISKY_PATH or CANCELLED.
   */
  reasonCode: string;
  httpStatus: number | null;
  finalPath: string | null;
  redirectChain: string[];
  evidenceChannel: EvidenceChannel;
  markerVisible: boolean;
  denyTextVisible: boolean;
  canaryInDom: boolean;
  canaryInNetwork: boolean;
  bodyInspection: BodyInspection;
  blockedRequests: number;
  errorMessage: string | null;
  durationMs: number | null;
  /** path is relative to the run directory, e.g. "screenshots/siswa_a__rapor.png". */
  screenshot: { path: string; sha256: string } | null;
  timestamp: string;
}

export interface RunFile {
  schemaVersion: 1;
  runId: string;
  toolVersion: string;
  product: string;
  state: RunState;
  policyStatus: PolicyStatus;
  policyHash: string;
  targetOrigin: string;
  startedAt: string;
  finishedAt: string | null;
  git: { commit: string | null; dirty: boolean | null };
  /** Column order. */
  actors: Actor[];
  /** Row order. */
  routes: RunRoute[];
  /** routes x actors, route-major, stable order. */
  cells: RunCell[];
  limitations: string[];
}

export interface UiState {
  mode: 'live' | 'replay';
  demo: boolean;
  run: RunFile | null;
  features: { policy: boolean; compare: boolean };
}

/** Payload of the `cell` server-sent event. */
export interface CellEvent {
  runId: string;
  cell: RunCell;
}

export interface PolicyRoute {
  id: string;
  name: string;
  path: string;
  kind: RouteKind;
  evidence: { marker?: string; canary?: string };
  expect: Partial<Record<string, Expectation>>;
}

export interface PolicyDocument {
  status: PolicyStatus;
  actors: Actor[];
  routes: PolicyRoute[];
}

export interface PolicyUpdate {
  routes: { id: string; expect: Partial<Record<string, Expectation>>; marker: string | null }[];
}

export interface RunSummary {
  runId: string;
  product: string;
  state: RunState;
  policyStatus: PolicyStatus;
  startedAt: string;
  counts: Record<Outcome, number>;
}

export type CompareGroup = 'fixed' | 'regressed' | 'unchanged' | 'new' | 'removed' | 'changed';

export interface CompareEntry {
  routeId: string;
  actorId: string;
  group: CompareGroup;
  before: RunCell | null;
  after: RunCell | null;
}

export interface CompareResult {
  baseRunId: string;
  headRunId: string;
  counts: Record<CompareGroup, number>;
  entries: CompareEntry[];
  /** Union of both runs' routes, newer run wins. Absent from servers older than 0.1.0. */
  routes?: { id: string; name: string; path: string }[];
}
