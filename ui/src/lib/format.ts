import type { RunFile, RunState } from '../types';

/** "2026-12-15T22-58-42-678Z-7be3e6" -> "7be3e6". */
export function shortRunId(runId: string): string {
  const dash = runId.lastIndexOf('-');
  return dash >= 0 && dash < runId.length - 1 ? runId.slice(dash + 1) : runId;
}

/** Stable identity of a cell, same as cellKey() in src/shared/types.ts. */
export function cellKey(routeId: string, actorId: string): string {
  return `${routeId}\u0000${actorId}`;
}

export const STATE_TEXT: Record<RunState, string> = {
  running: 'Running',
  completed: 'Completed',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

/** 83_000 -> "1:23", 3_723_000 -> "1:02:03". */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
}

/** Wall-clock time of a run: until finishedAt, or until `now` while it is still going. */
export function elapsedMs(run: RunFile, now: number): number {
  const end = run.finishedAt === null ? now : Date.parse(run.finishedAt);
  return end - Date.parse(run.startedAt);
}

/** Duration recorded in a saved run, used by replays: never the replay's own wall clock. */
export function recordedMs(run: RunFile): number {
  if (run.finishedAt !== null) return Date.parse(run.finishedAt) - Date.parse(run.startedAt);
  let last = Date.parse(run.startedAt);
  for (const cell of run.cells) {
    if (cell.verdict !== null) last = Math.max(last, Date.parse(cell.timestamp));
  }
  return last - Date.parse(run.startedAt);
}

const DATE_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : DATE_TIME.format(date);
}
