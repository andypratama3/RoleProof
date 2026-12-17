import { describe, expect, it } from 'vitest';
import {
  applyPositiveControl,
  computeVerdict,
  isProvenFinding,
  labelOutcome,
  mapOutcome,
  type VerdictContext,
} from '../../src/engine/verdict.ts';
import type { Route } from '../../src/config/schema.ts';
import type { Observation, Outcome, RunCell, Verdict } from '../../src/shared/types.ts';

const ctx: VerdictContext = { loginPaths: ['/login'] };
const markerRoute: Pick<Route, 'evidence'> = { evidence: { marker: 'Rapor' } };
const canaryRoute: Pick<Route, 'evidence'> = { evidence: { marker: 'Gaji', canary: 'CNRY-1' } };

/** Baseline: a clean 200 page with the marker visible and nothing else. */
function obs(overrides: Partial<Observation> = {}): Observation {
  return {
    routeId: 'r1',
    actorId: 'a1',
    sessionValid: true,
    documentStatus: 200,
    redirectChain: [],
    finalUrl: 'http://localhost:3000/rapor/1',
    markerVisible: true,
    denyTextVisible: false,
    canaryInDom: false,
    canaryInNetwork: false,
    bodyInspection: 'complete',
    blockedRequests: [],
    errorMessage: null,
    durationMs: 10,
    ...overrides,
  };
}

const critical = [{ url: 'http://localhost:3000/api', resourceType: 'fetch', critical: true }];
const nonCritical = [{ url: 'http://cdn.example/x.png', resourceType: 'image', critical: false }];

describe('computeVerdict rules', () => {
  it.each([
    // [label, observation, route, expected, verdict, outcome, reason, channel]
    [
      'R1 session invalid',
      obs({ sessionValid: false }),
      markerRoute,
      'allow',
      'INCONCLUSIVE',
      'REVIEW',
      'SESSION_INVALID',
      'none',
    ],
    [
      'R1 beats canary',
      obs({ sessionValid: false, canaryInDom: true }),
      canaryRoute,
      'deny',
      'INCONCLUSIVE',
      'REVIEW',
      'SESSION_INVALID',
      'none',
    ],
    [
      'R2 canary in DOM, allow',
      obs({ canaryInDom: true }),
      canaryRoute,
      'allow',
      'ALLOW',
      'OK',
      'CANARY_EXPOSED',
      'dom',
    ],
    [
      'R2 canary in network, deny',
      obs({ canaryInNetwork: true }),
      canaryRoute,
      'deny',
      'ALLOW',
      'LEAK',
      'CANARY_EXPOSED',
      'network',
    ],
    [
      'R2 DOM wins channel',
      obs({ canaryInDom: true, canaryInNetwork: true }),
      canaryRoute,
      'deny',
      'ALLOW',
      'LEAK',
      'CANARY_EXPOSED',
      'dom',
    ],
    [
      'R2 beats 403 + deny text',
      obs({ canaryInNetwork: true, documentStatus: 403, denyTextVisible: true }),
      canaryRoute,
      'deny',
      'ALLOW',
      'LEAK',
      'CANARY_EXPOSED',
      'network',
    ],
    [
      'R2 beats target error',
      obs({ canaryInDom: true, documentStatus: 500 }),
      canaryRoute,
      'deny',
      'ALLOW',
      'LEAK',
      'CANARY_EXPOSED',
      'dom',
    ],
    [
      'R3 500',
      obs({ documentStatus: 500 }),
      markerRoute,
      'allow',
      'ERROR',
      'REVIEW',
      'TARGET_ERROR',
      'none',
    ],
    [
      'R3 599',
      obs({ documentStatus: 599 }),
      markerRoute,
      'deny',
      'ERROR',
      'REVIEW',
      'TARGET_ERROR',
      'none',
    ],
    [
      'R3 null status',
      obs({ documentStatus: null }),
      markerRoute,
      'allow',
      'ERROR',
      'REVIEW',
      'TARGET_ERROR',
      'none',
    ],
    [
      'R3 error message',
      obs({ errorMessage: 'net::ERR_CONNECTION_REFUSED' }),
      markerRoute,
      'deny',
      'ERROR',
      'REVIEW',
      'TARGET_ERROR',
      'none',
    ],
    [
      'R3 600 is not 5xx',
      obs({ documentStatus: 600, markerVisible: false }),
      markerRoute,
      'allow',
      'INCONCLUSIVE',
      'REVIEW',
      'NO_EVIDENCE',
      'none',
    ],
    [
      'R4 incomplete with canary',
      obs({ bodyInspection: 'incomplete' }),
      canaryRoute,
      'deny',
      'INCONCLUSIVE',
      'REVIEW',
      'BODY_INCOMPLETE',
      'none',
    ],
    [
      'R4 incomplete without canary skips',
      obs({ bodyInspection: 'incomplete' }),
      markerRoute,
      'allow',
      'ALLOW',
      'OK',
      'MARKER_VISIBLE',
      'dom',
    ],
    [
      'R5 critical blocked, no marker',
      obs({ markerVisible: false, blockedRequests: critical }),
      markerRoute,
      'allow',
      'INCONCLUSIVE',
      'REVIEW',
      'GUARD_BLOCKED',
      'none',
    ],
    [
      'R5 beats 403',
      obs({ markerVisible: false, blockedRequests: critical, documentStatus: 403 }),
      markerRoute,
      'deny',
      'INCONCLUSIVE',
      'REVIEW',
      'GUARD_BLOCKED',
      'none',
    ],
    [
      'R5 marker visible overrides block',
      obs({ blockedRequests: critical }),
      markerRoute,
      'allow',
      'ALLOW',
      'OK',
      'MARKER_VISIBLE',
      'dom',
    ],
    [
      'R5 non-critical ignored',
      obs({ markerVisible: false, blockedRequests: nonCritical, documentStatus: 403 }),
      markerRoute,
      'deny',
      'DENY',
      'OK',
      'HTTP_DENIED',
      'none',
    ],
    [
      'R6 401 deny',
      obs({ documentStatus: 401, markerVisible: false }),
      markerRoute,
      'deny',
      'DENY',
      'OK',
      'HTTP_DENIED',
      'none',
    ],
    [
      'R6 403 allow',
      obs({ documentStatus: 403 }),
      markerRoute,
      'allow',
      'DENY',
      'BLOCKED',
      'HTTP_DENIED',
      'none',
    ],
    [
      'R7 login redirect deny',
      obs({ finalUrl: 'http://localhost:3000/login?next=%2Frapor', markerVisible: false }),
      markerRoute,
      'deny',
      'DENY',
      'OK',
      'LOGIN_REDIRECT',
      'none',
    ],
    [
      'R7 login redirect allow',
      obs({ finalUrl: 'http://localhost:3000/login' }),
      markerRoute,
      'allow',
      'DENY',
      'BLOCKED',
      'LOGIN_REDIRECT',
      'none',
    ],
    [
      'R7 path prefix is not login',
      obs({ finalUrl: 'http://localhost:3000/login-help' }),
      markerRoute,
      'allow',
      'ALLOW',
      'OK',
      'MARKER_VISIBLE',
      'dom',
    ],
    [
      'R7 null finalUrl skips',
      obs({ finalUrl: null }),
      markerRoute,
      'allow',
      'ALLOW',
      'OK',
      'MARKER_VISIBLE',
      'dom',
    ],
    [
      'R7 unparsable finalUrl skips',
      obs({ finalUrl: '/login' }),
      markerRoute,
      'allow',
      'ALLOW',
      'OK',
      'MARKER_VISIBLE',
      'dom',
    ],
    [
      'R8 marker + deny text',
      obs({ denyTextVisible: true }),
      markerRoute,
      'allow',
      'INCONCLUSIVE',
      'REVIEW',
      'MARKER_CONFLICT',
      'none',
    ],
    [
      'R8 conflict expected deny',
      obs({ denyTextVisible: true }),
      markerRoute,
      'deny',
      'INCONCLUSIVE',
      'REVIEW',
      'MARKER_CONFLICT',
      'none',
    ],
    [
      'R9 deny text deny',
      obs({ markerVisible: false, denyTextVisible: true }),
      markerRoute,
      'deny',
      'DENY',
      'OK',
      'DENY_TEXT',
      'dom',
    ],
    [
      'R9 deny text allow (B4 shape)',
      obs({ markerVisible: false, denyTextVisible: true }),
      markerRoute,
      'allow',
      'DENY',
      'BLOCKED',
      'DENY_TEXT',
      'dom',
    ],
    [
      'R10 404',
      obs({ documentStatus: 404, markerVisible: false }),
      markerRoute,
      'deny',
      'INCONCLUSIVE',
      'REVIEW',
      'NOT_FOUND',
      'none',
    ],
    [
      'R10 404 with marker',
      obs({ documentStatus: 404 }),
      markerRoute,
      'allow',
      'INCONCLUSIVE',
      'REVIEW',
      'NOT_FOUND',
      'none',
    ],
    ['R11 marker allow', obs(), markerRoute, 'allow', 'ALLOW', 'OK', 'MARKER_VISIBLE', 'dom'],
    [
      'R11 marker deny (B3 shape)',
      obs({ documentStatus: 204 }),
      markerRoute,
      'deny',
      'ALLOW',
      'LEAK',
      'MARKER_VISIBLE',
      'dom',
    ],
    [
      'R12 canary missing',
      obs(),
      canaryRoute,
      'allow',
      'INCONCLUSIVE',
      'REVIEW',
      'CANARY_MISSING',
      'none',
    ],
    [
      'R12 canary missing deny',
      obs({ documentStatus: 299 }),
      canaryRoute,
      'deny',
      'INCONCLUSIVE',
      'REVIEW',
      'CANARY_MISSING',
      'none',
    ],
    [
      'R13 no marker on 200',
      obs({ markerVisible: false }),
      markerRoute,
      'allow',
      'INCONCLUSIVE',
      'REVIEW',
      'NO_EVIDENCE',
      'none',
    ],
    [
      'R13 3xx with marker',
      obs({ documentStatus: 302 }),
      markerRoute,
      'deny',
      'INCONCLUSIVE',
      'REVIEW',
      'NO_EVIDENCE',
      'none',
    ],
    [
      'R13 199 with marker',
      obs({ documentStatus: 199 }),
      markerRoute,
      'allow',
      'INCONCLUSIVE',
      'REVIEW',
      'NO_EVIDENCE',
      'none',
    ],
  ] as const)(
    '%s',
    (_label, observation, route, expected, verdict, outcome, reasonCode, evidenceChannel) => {
      expect(computeVerdict(observation, route, expected, ctx)).toEqual({
        verdict,
        outcome,
        reasonCode,
        evidenceChannel,
      });
    },
  );

  it('is deterministic and does not mutate inputs', () => {
    const o = obs({ canaryInNetwork: true });
    const snapshot = structuredClone(o);
    const first = computeVerdict(o, canaryRoute, 'deny', ctx);
    for (let i = 0; i < 100; i++)
      expect(computeVerdict(o, canaryRoute, 'deny', ctx)).toEqual(first);
    expect(o).toEqual(snapshot);
  });
});

describe('mapOutcome', () => {
  it.each([
    ['ALLOW', 'allow', 'OK'],
    ['ALLOW', 'deny', 'LEAK'],
    ['DENY', 'deny', 'OK'],
    ['DENY', 'allow', 'BLOCKED'],
    ['INCONCLUSIVE', 'allow', 'REVIEW'],
    ['INCONCLUSIVE', 'deny', 'REVIEW'],
    ['ERROR', 'allow', 'REVIEW'],
    ['ERROR', 'deny', 'REVIEW'],
  ] as const)('%s + %s -> %s', (verdict, expected, outcome) => {
    expect(mapOutcome(verdict, expected)).toBe(outcome);
  });
});

function cell(
  routeId: string,
  verdict: Verdict | null,
  expected: 'allow' | 'deny',
  outcome: Outcome,
  reasonCode: string,
): RunCell {
  return {
    routeId,
    actorId: `${routeId}-${verdict}-${expected}`,
    expected,
    verdict,
    outcome,
    reasonCode,
    httpStatus: 200,
    finalPath: '/',
    redirectChain: [],
    evidenceChannel: 'none',
    markerVisible: false,
    denyTextVisible: false,
    canaryInDom: false,
    canaryInNetwork: false,
    bodyInspection: 'complete',
    blockedRequests: 0,
    errorMessage: null,
    durationMs: 1,
    screenshot: null,
    timestamp: '2026-01-01T00:00:00.000Z',
  };
}

describe('applyPositiveControl', () => {
  it('turns correct DENY into REVIEW when the route has no ALLOW', () => {
    const cells = [
      cell('r1', 'DENY', 'deny', 'OK', 'HTTP_DENIED'),
      cell('r1', 'DENY', 'deny', 'OK', 'LOGIN_REDIRECT'),
    ];
    const out = applyPositiveControl(cells);
    expect(out.map((c) => [c.outcome, c.reasonCode])).toEqual([
      ['REVIEW', 'HTTP_DENIED+BASELINE_UNPROVEN'],
      ['REVIEW', 'LOGIN_REDIRECT+BASELINE_UNPROVEN'],
    ]);
    expect(cells[0]?.outcome).toBe('OK');
  });

  it('keeps DENY as OK when another actor got ALLOW on the same route', () => {
    const cells = [
      cell('r1', 'ALLOW', 'allow', 'OK', 'MARKER_VISIBLE'),
      cell('r1', 'DENY', 'deny', 'OK', 'HTTP_DENIED'),
    ];
    expect(applyPositiveControl(cells)).toEqual(cells);
  });

  it('isolates routes: ALLOW on r1 does not prove r2', () => {
    const out = applyPositiveControl([
      cell('r1', 'ALLOW', 'deny', 'LEAK', 'CANARY_EXPOSED'),
      cell('r2', 'DENY', 'deny', 'OK', 'DENY_TEXT'),
    ]);
    expect(out[0]?.outcome).toBe('LEAK');
    expect(out[1]?.outcome).toBe('REVIEW');
  });

  it('leaves BLOCKED, REVIEW and NOT_TESTED cells untouched', () => {
    const cells = [
      cell('r1', 'DENY', 'allow', 'BLOCKED', 'HTTP_DENIED'),
      cell('r1', 'INCONCLUSIVE', 'deny', 'REVIEW', 'NO_EVIDENCE'),
      cell('r1', null, 'deny', 'NOT_TESTED', 'NOT_TESTED'),
    ];
    expect(applyPositiveControl(cells)).toEqual(cells);
  });

  it('is idempotent', () => {
    const once = applyPositiveControl([cell('r1', 'DENY', 'deny', 'OK', 'HTTP_DENIED')]);
    expect(applyPositiveControl(once)).toEqual(once);
  });
});

describe('preliminary labeling', () => {
  it.each(['OK', 'LEAK', 'BLOCKED', 'REVIEW', 'NOT_TESTED'] as const)('labels %s', (outcome) => {
    expect(labelOutcome(outcome, 'preliminary')).toBe(`${outcome} (PRELIMINARY)`);
    expect(labelOutcome(outcome, 'approved')).toBe(outcome);
  });

  it.each([
    ['LEAK', 'approved', true],
    ['BLOCKED', 'approved', true],
    ['LEAK', 'preliminary', false],
    ['BLOCKED', 'preliminary', false],
    ['OK', 'approved', false],
    ['REVIEW', 'approved', false],
  ] as const)('%s under %s policy proven=%s', (outcome, status, proven) => {
    expect(isProvenFinding(outcome, status)).toBe(proven);
  });
});
