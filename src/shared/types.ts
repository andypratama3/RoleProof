import { z } from 'zod';

export const verdictSchema = z.enum(['ALLOW', 'DENY', 'INCONCLUSIVE', 'ERROR']);
export const outcomeSchema = z.enum(['OK', 'LEAK', 'BLOCKED', 'REVIEW', 'NOT_TESTED']);
export const evidenceChannelSchema = z.enum(['dom', 'network', 'none']);
export const bodyInspectionSchema = z.enum(['complete', 'incomplete', 'skipped']);
export const expectationSchema = z.enum(['allow', 'deny']);
export const policyStatusSchema = z.enum(['approved', 'preliminary']);

export type Verdict = z.infer<typeof verdictSchema>;
export type Outcome = z.infer<typeof outcomeSchema>;
export type EvidenceChannel = z.infer<typeof evidenceChannelSchema>;
export type PolicyStatus = z.infer<typeof policyStatusSchema>;

/** Reason codes of the 13 verdict rules, in priority order. */
export const REASON_CODES = [
  'SESSION_INVALID',
  'CANARY_EXPOSED',
  'TARGET_ERROR',
  'BODY_INCOMPLETE',
  'GUARD_BLOCKED',
  'HTTP_DENIED',
  'LOGIN_REDIRECT',
  'MARKER_CONFLICT',
  'DENY_TEXT',
  'NOT_FOUND',
  'MARKER_VISIBLE',
  'CANARY_MISSING',
  'NO_EVIDENCE',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];
export const BASELINE_UNPROVEN_SUFFIX = '+BASELINE_UNPROVEN';

export const observationSchema = z.strictObject({
  routeId: z.string().min(1),
  actorId: z.string().min(1),
  sessionValid: z.boolean(),
  documentStatus: z.int().nullable(),
  redirectChain: z.array(z.string()),
  finalUrl: z.string().nullable(),
  markerVisible: z.boolean(),
  denyTextVisible: z.boolean(),
  canaryInDom: z.boolean(),
  canaryInNetwork: z.boolean(),
  bodyInspection: bodyInspectionSchema,
  blockedRequests: z.array(
    z.strictObject({
      url: z.string(),
      resourceType: z.string(),
      critical: z.boolean(),
    }),
  ),
  errorMessage: z.string().nullable(),
  durationMs: z.number().nonnegative(),
});
export type Observation = z.infer<typeof observationSchema>;

export const runCellSchema = z.strictObject({
  routeId: z.string().min(1),
  actorId: z.string().min(1),
  expected: expectationSchema.nullable(),
  verdict: verdictSchema.nullable(),
  outcome: outcomeSchema,
  reasonCode: z.string().min(1),
  httpStatus: z.int().nullable(),
  finalPath: z.string().nullable(),
  redirectChain: z.array(z.string()),
  evidenceChannel: evidenceChannelSchema,
  markerVisible: z.boolean(),
  denyTextVisible: z.boolean(),
  canaryInDom: z.boolean(),
  canaryInNetwork: z.boolean(),
  bodyInspection: bodyInspectionSchema,
  blockedRequests: z.int().nonnegative(),
  errorMessage: z.string().nullable(),
  durationMs: z.number().nonnegative().nullable(),
  screenshot: z.strictObject({ path: z.string(), sha256: z.string() }).nullable(),
  timestamp: z.iso.datetime(),
});
export type RunCell = z.infer<typeof runCellSchema>;

/** Route metadata copied into run.json so reports and the UI never need the policy file. */
export const runRouteSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  path: z.string().min(1),
  kind: z.enum(['list', 'object', 'action', 'public']),
});
export type RunRoute = z.infer<typeof runRouteSchema>;

export const runFileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  runId: z.string().min(1),
  toolVersion: z.string().min(1),
  /** config.product, so reports never need the config file (module boundary: reports read run.json only). */
  product: z.string().min(1),
  state: z.enum(['running', 'completed', 'cancelled', 'failed']),
  policyStatus: policyStatusSchema,
  policyHash: z.string().regex(/^[0-9a-f]{64}$/),
  targetOrigin: z.string().min(1),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
  git: z.strictObject({
    commit: z.string().nullable(),
    dirty: z.boolean().nullable(),
  }),
  actors: z.array(
    z.strictObject({ id: z.string(), role: z.string(), auth: z.enum(['none', 'form']) }),
  ),
  routes: z.array(runRouteSchema),
  cells: z.array(runCellSchema),
  limitations: z.array(z.string()),
});
export type RunFile = z.infer<typeof runFileSchema>;

/** Stable identity of a cell across runs. */
export function cellKey(routeId: string, actorId: string): string {
  return `${routeId}\u0000${actorId}`;
}
