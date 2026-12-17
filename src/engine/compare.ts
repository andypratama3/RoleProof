import type { Outcome, RunCell, RunFile } from '../shared/types.ts';
import { cellKey } from '../shared/types.ts';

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
}

const GROUP_ORDER: readonly CompareGroup[] = [
  'fixed',
  'regressed',
  'changed',
  'new',
  'removed',
  'unchanged',
];

const FAILING: Partial<Record<Outcome, true>> = { LEAK: true, BLOCKED: true };

function groupOf(before: RunCell | null, after: RunCell | null): CompareGroup {
  if (!before) return 'new';
  if (!after) return 'removed';
  if (FAILING[before.outcome] && after.outcome === 'OK') return 'fixed';
  if (before.outcome === 'OK' && FAILING[after.outcome]) return 'regressed';
  if (before.outcome === after.outcome && before.reasonCode === after.reasonCode) {
    return 'unchanged';
  }
  return 'changed';
}

/** Req 12.2-12.7. Rows follow base route order, then head-only routes; actors follow run.actors. */
export function compareRuns(base: RunFile, head: RunFile): CompareResult {
  const beforeCells = new Map(base.cells.map((c) => [cellKey(c.routeId, c.actorId), c]));
  const afterCells = new Map(head.cells.map((c) => [cellKey(c.routeId, c.actorId), c]));
  const routeIds = new Set([...base.cells, ...head.cells].map((c) => c.routeId));
  const actorIds = new Set([
    ...base.actors.map((a) => a.id),
    ...base.cells.map((c) => c.actorId),
    ...head.actors.map((a) => a.id),
    ...head.cells.map((c) => c.actorId),
  ]);

  const counts: Record<CompareGroup, number> = {
    fixed: 0,
    regressed: 0,
    unchanged: 0,
    new: 0,
    removed: 0,
    changed: 0,
  };
  const entries: CompareEntry[] = [];
  for (const routeId of routeIds) {
    for (const actorId of actorIds) {
      const key = cellKey(routeId, actorId);
      const before = beforeCells.get(key) ?? null;
      const after = afterCells.get(key) ?? null;
      if (!before && !after) continue;
      const group = groupOf(before, after);
      counts[group]++;
      entries.push({ routeId, actorId, group, before, after });
    }
  }
  return { baseRunId: base.runId, headRunId: head.runId, counts, entries };
}

/** Req 12.8-12.9: counts for every group, details for fixed and regressed cells. */
export function formatCompare(result: CompareResult): string {
  const lines = [`Compare ${result.baseRunId} -> ${result.headRunId}`];
  for (const group of GROUP_ORDER) lines.push(`  ${group}: ${result.counts[group]}`);
  for (const group of ['fixed', 'regressed'] as const) {
    const rows = result.entries.filter((entry) => entry.group === group);
    if (rows.length === 0) continue;
    lines.push('', `${group === 'fixed' ? 'Fixed' : 'Regressed'}:`);
    for (const { routeId, actorId, before, after } of rows) {
      if (before && after) {
        lines.push(
          `  ${routeId} / ${actorId}: ${before.outcome} (${before.reasonCode}) -> ` +
            `${after.outcome} (${after.reasonCode})`,
        );
      }
    }
  }
  return `${lines.join('\n')}\n`;
}
