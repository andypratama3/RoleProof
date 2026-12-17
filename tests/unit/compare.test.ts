import { describe, expect, it } from 'vitest';
import { compareRuns, formatCompare } from '../../src/engine/compare.ts';
import { runFileSchema, type Outcome, type RunCell, type RunFile } from '../../src/shared/types.ts';

function cell(routeId: string, actorId: string, outcome: Outcome, reasonCode: string): RunCell {
  return {
    routeId,
    actorId,
    expected: 'deny',
    verdict: null,
    outcome,
    reasonCode,
    httpStatus: 200,
    finalPath: '/x',
    redirectChain: [],
    evidenceChannel: 'dom',
    markerVisible: false,
    denyTextVisible: false,
    canaryInDom: false,
    canaryInNetwork: false,
    bodyInspection: 'complete',
    blockedRequests: 0,
    errorMessage: null,
    durationMs: 10,
    screenshot: null,
    timestamp: '2026-12-01T00:00:00.000Z',
  };
}

function run(runId: string, actors: string[], cells: RunCell[]): RunFile {
  return runFileSchema.parse({
    schemaVersion: 1,
    runId,
    toolVersion: '0.1.0',
    product: 'KelasKu',
    state: 'completed',
    policyStatus: 'approved',
    policyHash: 'a'.repeat(64),
    targetOrigin: 'http://localhost:3000',
    startedAt: '2026-12-01T00:00:00.000Z',
    finishedAt: '2026-12-01T00:01:00.000Z',
    git: { commit: null, dirty: null },
    actors: actors.map((id) => ({ id, role: id, auth: 'form' as const })),
    routes: [...new Set(cells.map((c) => c.routeId))].map((id) => ({
      id,
      name: id,
      path: `/${id}`,
      kind: 'list' as const,
    })),
    cells,
    limitations: [],
  });
}

const base = run(
  'run-a',
  ['guru', 'siswa'],
  [
    cell('rapor', 'siswa', 'LEAK', 'MARKER_VISIBLE'),
    cell('rapor', 'guru', 'OK', 'MARKER_VISIBLE'),
    cell('nilai', 'siswa', 'OK', 'HTTP_DENIED'),
    cell('nilai', 'guru', 'BLOCKED', 'HTTP_DENIED'),
    cell('gaji', 'siswa', 'OK', 'HTTP_DENIED'),
    cell('gaji', 'guru', 'OK', 'MARKER_VISIBLE'),
  ],
);
const head = run(
  'run-b',
  ['guru', 'siswa', 'admin'],
  [
    cell('rapor', 'guru', 'OK', 'MARKER_VISIBLE'),
    cell('rapor', 'siswa', 'OK', 'HTTP_DENIED'),
    cell('rapor', 'admin', 'OK', 'MARKER_VISIBLE'),
    cell('nilai', 'guru', 'BLOCKED', 'HTTP_DENIED'),
    cell('nilai', 'siswa', 'LEAK', 'CANARY_EXPOSED'),
    cell('gaji', 'guru', 'OK', 'LOGIN_REDIRECT'),
    cell('jadwal', 'siswa', 'REVIEW', 'NO_EVIDENCE'),
  ],
);

describe('compareRuns', () => {
  const result = compareRuns(base, head);

  it('groups every cell and keeps base route order, then head-only routes, actors by run.actors', () => {
    expect(result.entries.map((e) => [e.routeId, e.actorId, e.group])).toEqual([
      ['rapor', 'guru', 'unchanged'],
      ['rapor', 'siswa', 'fixed'],
      ['rapor', 'admin', 'new'],
      ['nilai', 'guru', 'unchanged'],
      ['nilai', 'siswa', 'regressed'],
      ['gaji', 'guru', 'changed'],
      ['gaji', 'siswa', 'removed'],
      ['jadwal', 'siswa', 'new'],
    ]);
    expect(result.counts).toEqual({
      fixed: 1,
      regressed: 1,
      unchanged: 2,
      new: 2,
      removed: 1,
      changed: 1,
    });
    expect(result).toMatchObject({ baseRunId: 'run-a', headRunId: 'run-b' });
  });

  it('carries the before and after cells', () => {
    const fixed = result.entries.find((e) => e.group === 'fixed');
    expect(fixed?.before?.outcome).toBe('LEAK');
    expect(fixed?.after?.outcome).toBe('OK');
    const removed = result.entries.find((e) => e.group === 'removed');
    expect(removed?.after).toBeNull();
  });

  it('treats an OK to REVIEW move as changed, not regressed', () => {
    const r = compareRuns(
      run('a', ['guru'], [cell('x', 'guru', 'OK', 'HTTP_DENIED')]),
      run('b', ['guru'], [cell('x', 'guru', 'REVIEW', 'NO_EVIDENCE')]),
    );
    expect(r.entries.map((e) => e.group)).toEqual(['changed']);
  });
});

describe('formatCompare', () => {
  it('prints counts for every group and details for fixed and regressed cells', () => {
    const text = formatCompare(compareRuns(base, head));
    for (const line of [
      'Compare run-a -> run-b',
      '  fixed: 1',
      '  regressed: 1',
      '  changed: 1',
      '  new: 2',
      '  removed: 1',
      '  unchanged: 2',
      'Fixed:',
      '  rapor / siswa: LEAK (MARKER_VISIBLE) -> OK (HTTP_DENIED)',
      'Regressed:',
      '  nilai / siswa: OK (HTTP_DENIED) -> LEAK (CANARY_EXPOSED)',
    ]) {
      expect(text.split('\n')).toContain(line);
    }
    expect(text).not.toContain('gaji');
  });
});
