import { isProvenFinding, labelOutcome } from '../engine/verdict.ts';
import { stripUrl } from '../shared/redact.ts';
import {
  cellKey,
  outcomeSchema,
  type Outcome,
  type RunCell,
  type RunFile,
  type RunRoute,
} from '../shared/types.ts';
import type { Evidence } from './evidence.ts';
import { explainReason, type ReportText } from './i18n.ts';

export const OUTCOMES = outcomeSchema.options;

/** Chapter numbers shared by the DOCX and HTML reports (the cover is not numbered). */
export const CHAPTER = {
  summary: 1,
  environment: 2,
  matrix: 3,
  blackBox: 4,
  findings: 5,
  notTested: 6,
  appendix: 7,
} as const;

/** How many LEAK/BLOCKED cells the summary names before pointing to the findings chapter. */
export const KEY_FINDINGS = 10;

/** A matrix with more actors than this goes on a landscape page, like the black-box table. */
export const WIDE_MATRIX_ACTORS = 6;

/** Format-neutral table cell, so the DOCX and HTML reports show the same rows. */
export interface CellData {
  lines: readonly string[];
  /** Colours the cell with the outcome palette; the text always states the outcome too. */
  outcome?: Outcome;
  strong?: boolean;
  numeric?: boolean;
}
export type CellInput = string | CellData;

type Actor = RunFile['actors'][number];
type RouteInfo = Pick<RunRoute, 'id' | 'name' | 'path'>;
export type ScreenshotCell = RunCell & { screenshot: NonNullable<RunCell['screenshot']> };

/** Everything the reports show, derived from run.json and the screenshot files only. */
export interface ReportModel {
  run: RunFile;
  routes: ReadonlyMap<string, RunRoute>;
  actors: ReadonlyMap<string, Actor>;
  cells: ReadonlyMap<string, RunCell>;
  counts: Readonly<Record<Outcome, number>>;
  /** LEAK, then BLOCKED, then REVIEW cells, each group in run order. */
  findings: readonly RunCell[];
  notTested: readonly RunCell[];
  /** Cells whose run.json entry names a screenshot. */
  screenshots: readonly ScreenshotCell[];
  /** By `cellKey`, for every cell with a screenshot. */
  evidence: ReadonlyMap<string, Evidence>;
}

const FINDING_ORDER: Readonly<Record<Outcome, number>> = {
  LEAK: 0,
  BLOCKED: 1,
  REVIEW: 2,
  OK: 3,
  NOT_TESTED: 3,
};

export function isFinding(cell: RunCell): boolean {
  return FINDING_ORDER[cell.outcome] < 3;
}

export function createModel(run: RunFile, evidence: ReadonlyMap<string, Evidence>): ReportModel {
  const counts: Record<Outcome, number> = { OK: 0, LEAK: 0, BLOCKED: 0, REVIEW: 0, NOT_TESTED: 0 };
  for (const cell of run.cells) counts[cell.outcome]++;
  return {
    run,
    routes: new Map(run.routes.map((r) => [r.id, r])),
    actors: new Map(run.actors.map((a) => [a.id, a])),
    cells: new Map(run.cells.map((c) => [cellKey(c.routeId, c.actorId), c])),
    counts,
    // Array.prototype.sort is stable, so run order is kept inside each outcome.
    findings: run.cells
      .filter(isFinding)
      .sort((a, b) => FINDING_ORDER[a.outcome] - FINDING_ORDER[b.outcome]),
    notTested: run.cells.filter((c) => c.outcome === 'NOT_TESTED'),
    screenshots: run.cells.filter((c): c is ScreenshotCell => c.screenshot !== null),
    evidence,
  };
}

export function routeOf(model: ReportModel, cell: RunCell): RouteInfo {
  return model.routes.get(cell.routeId) ?? { id: cell.routeId, name: cell.routeId, path: '-' };
}

export function roleOf(model: ReportModel, actorId: string): string {
  return model.actors.get(actorId)?.role ?? '-';
}

export function actorText(model: ReportModel, actorId: string): string {
  return `${actorId} (${roleOf(model, actorId)})`;
}

export function evidenceOf(model: ReportModel, cell: RunCell): Evidence | undefined {
  return model.evidence.get(cellKey(cell.routeId, cell.actorId));
}

/** Black-box "Kesimpulan"; like `labelOutcome`, it carries PRELIMINARY under a draft policy. */
export function conclusionText(t: ReportText, model: ReportModel, outcome: Outcome): string {
  return model.run.policyStatus === 'preliminary'
    ? `${t.conclusion[outcome]} (PRELIMINARY)`
    : t.conclusion[outcome];
}

export function findingStatusText(t: ReportText, model: ReportModel, cell: RunCell): string {
  if (cell.outcome === 'REVIEW') return t.findingStatus.review;
  return isProvenFinding(cell.outcome, model.run.policyStatus)
    ? t.findingStatus.proven
    : t.findingStatus.notProven;
}

export function expectedText(t: ReportText, cell: RunCell): string {
  return cell.expected === null ? t.expected.none : t.expected[cell.expected];
}

/** Black-box "Hasil aktual": the verdict in words plus the facts behind it. */
export function actualText(t: ReportText, cell: RunCell, routePath: string): string {
  if (cell.verdict === null) return `${t.verdict.none} (${cell.reasonCode})`;
  const facts = [cell.reasonCode];
  if (cell.evidenceChannel !== 'none') facts.push(cell.evidenceChannel);
  if (cell.httpStatus !== null) facts.push(`HTTP ${cell.httpStatus}`);
  if (cell.finalPath !== null && cell.finalPath !== routePath) {
    facts.push(`${t.finalPathNote} ${stripUrl(cell.finalPath)}`);
  }
  return `${t.verdict[cell.verdict]} (${facts.join(', ')})`;
}

export function stepText(t: ReportText, model: ReportModel, cell: RunCell): string {
  const path = routeOf(model, cell).path;
  return model.run.actors.find((a) => a.id === cell.actorId)?.auth === 'none'
    ? t.stepGuest(path)
    : t.stepLogin(cell.actorId, path);
}

export function evidenceStatusText(t: ReportText, model: ReportModel, cell: RunCell): string {
  if (cell.screenshot === null) return t.evidence.none;
  return t.evidence[evidenceOf(model, cell)?.status ?? 'unavailable'];
}

/** Black-box "Bukti": screenshot file name and a short hash, or why there is none. */
export function evidenceLines(t: ReportText, model: ReportModel, cell: RunCell): string[] {
  if (cell.screenshot === null) return [t.evidence.none];
  const name = cell.screenshot.path.split(/[\\/]/).pop() || cell.screenshot.path;
  const status = evidenceOf(model, cell)?.status ?? 'unavailable';
  if (status === 'unavailable') return [name, t.evidence.unavailable];
  const sha = `sha256 ${cell.screenshot.sha256.slice(0, 12)}`;
  return status === 'verified' ? [name, sha] : [name, sha, t.evidence.mismatch];
}

export function formatTime(iso: string): string {
  return `${new Date(iso).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

function flag(t: ReportText, value: boolean): string {
  return value ? t.yes : t.no;
}

function commitText(t: ReportText, run: RunFile): string {
  if (run.git.commit === null) return t.notAvailable;
  return run.git.dirty === true ? `${run.git.commit} (${t.uncommitted})` : run.git.commit;
}

function finishedText(t: ReportText, run: RunFile): string {
  if (run.finishedAt === null) return t.notFinished;
  const seconds = Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000);
  return `${formatTime(run.finishedAt)} (${t.fields.duration.toLowerCase()} ${t.seconds(seconds)})`;
}

export type Row = readonly [string, string];

/** Cover facts: product, target, time, commit and policy status (PRD section 13). */
export function coverRows(t: ReportText, model: ReportModel): Row[] {
  const { run } = model;
  return [
    [t.fields.product, run.product],
    [t.fields.target, run.targetOrigin],
    [t.fields.started, formatTime(run.startedAt)],
    [t.fields.finished, finishedText(t, run)],
    [t.fields.runId, run.runId],
    [t.fields.commit, commitText(t, run)],
    [t.fields.toolVersion, run.toolVersion],
    [t.fields.policyStatus, t.policyStatus[run.policyStatus]],
    [t.fields.runState, t.runState[run.state]],
  ];
}

export function scopeText(t: ReportText, model: ReportModel): string {
  const { run } = model;
  return t.scope(run.routes.length, run.actors.length, run.cells.length);
}

export function environmentRows(t: ReportText, model: ReportModel): Row[] {
  const { run } = model;
  return [
    [t.fields.target, run.targetOrigin],
    [t.fields.scope, scopeText(t, model)],
    [t.fields.started, formatTime(run.startedAt)],
    [t.fields.finished, finishedText(t, run)],
    [t.fields.commit, commitText(t, run)],
    [t.fields.toolVersion, run.toolVersion],
    [t.fields.policyStatus, t.policyStatus[run.policyStatus]],
    [t.fields.policyHash, run.policyHash],
  ];
}

export function versionRows(t: ReportText, model: ReportModel): Row[] {
  const { run } = model;
  return [
    [t.fields.policyHash, run.policyHash],
    [t.fields.toolVersion, run.toolVersion],
    [t.fields.schemaVersion, String(run.schemaVersion)],
    [t.fields.runId, run.runId],
  ];
}

/** Every recorded fact of one cell, for the finding details. */
export function factRows(t: ReportText, model: ReportModel, cell: RunCell): Row[] {
  const route = routeOf(model, cell);
  return [
    [t.fields.route, route.name === route.id ? route.id : `${route.name} (${route.id})`],
    [t.fields.path, route.path],
    [t.fields.actor, actorText(model, cell.actorId)],
    [t.fields.expected, expectedText(t, cell)],
    [t.fields.verdict, cell.verdict ?? t.verdict.none],
    [t.fields.outcome, labelOutcome(cell.outcome, model.run.policyStatus)],
    [t.fields.findingStatus, findingStatusText(t, model, cell)],
    [t.fields.reasonCode, cell.reasonCode],
    [t.fields.reason, explainReason(cell.reasonCode, t)],
    [t.fields.channel, cell.evidenceChannel],
    [t.fields.httpStatus, cell.httpStatus === null ? '-' : String(cell.httpStatus)],
    [t.fields.finalPath, cell.finalPath === null ? '-' : stripUrl(cell.finalPath)],
    [
      t.fields.redirects,
      cell.redirectChain.length === 0 ? '-' : cell.redirectChain.map(stripUrl).join(' → '),
    ],
    [t.fields.marker, flag(t, cell.markerVisible)],
    [t.fields.denyText, flag(t, cell.denyTextVisible)],
    [t.fields.canaryDom, flag(t, cell.canaryInDom)],
    [t.fields.canaryNetwork, flag(t, cell.canaryInNetwork)],
    [t.fields.body, t.bodyInspection[cell.bodyInspection]],
    [t.fields.blocked, String(cell.blockedRequests)],
    [t.fields.error, cell.errorMessage ?? '-'],
    [t.fields.duration, cell.durationMs === null ? '-' : `${Math.round(cell.durationMs)} ms`],
    [t.fields.timestamp, formatTime(cell.timestamp)],
    [t.fields.screenshot, cell.screenshot?.path ?? t.evidence.none],
    [
      t.fields.sha256,
      cell.screenshot === null
        ? '-'
        : `${cell.screenshot.sha256} (${evidenceStatusText(t, model, cell)})`,
    ],
  ];
}

/** Summary table: counts per outcome, computed from the cells (PRD section 13). */
export function summaryRows(t: ReportText, model: ReportModel): CellInput[][] {
  const { run, counts } = model;
  return [
    ...OUTCOMES.map((outcome): CellInput[] => [
      { lines: [labelOutcome(outcome, run.policyStatus)], outcome },
      t.outcomeMeaning[outcome],
      { lines: [String(counts[outcome])], numeric: true },
    ]),
    [
      { lines: [t.fields.total], strong: true },
      scopeText(t, model),
      { lines: [String(run.cells.length)], strong: true, numeric: true },
    ],
  ];
}

export function actorRows(model: ReportModel): CellInput[][] {
  return model.run.actors.map((actor, i) => [String(i + 1), actor.id, actor.role]);
}

export function matrixHeader(t: ReportText, model: ReportModel): string[] {
  return [t.columns.route, ...model.run.actors.map((a) => `${a.id} (${a.role})`)];
}

/** Routes x actors; each cell states its outcome, then `expected → verdict`. */
export function matrixRows(model: ReportModel): CellInput[][] {
  const { run } = model;
  return run.routes.map((route): CellInput[] => [
    { lines: [route.name, route.path], strong: true },
    ...run.actors.map((actor): CellInput => {
      const cell = model.cells.get(cellKey(route.id, actor.id));
      if (cell === undefined) return '-';
      return {
        lines: [
          labelOutcome(cell.outcome, run.policyStatus),
          `${cell.expected ?? '-'} → ${cell.verdict ?? '-'}`,
        ],
        outcome: cell.outcome,
      };
    }),
  ]);
}

/** One row per cell, tested or not: No | Scenario | Actor | Steps | Expected | Actual | Conclusion | Evidence. */
export function blackBoxRows(t: ReportText, model: ReportModel): CellInput[][] {
  return model.run.cells.map((cell, i): CellInput[] => {
    const route = routeOf(model, cell);
    return [
      { lines: [String(i + 1)], numeric: true },
      { lines: route.name === route.id ? [route.name] : [route.name, `(${route.id})`] },
      actorText(model, cell.actorId),
      stepText(t, model, cell),
      expectedText(t, cell),
      actualText(t, cell, route.path),
      { lines: [conclusionText(t, model, cell.outcome)], outcome: cell.outcome },
      { lines: evidenceLines(t, model, cell) },
    ];
  });
}

export function notTestedRows(t: ReportText, model: ReportModel): CellInput[][] {
  return model.notTested.map((cell, i): CellInput[] => {
    const route = routeOf(model, cell);
    return [
      { lines: [String(i + 1)], numeric: true },
      { lines: [route.name, route.path] },
      actorText(model, cell.actorId),
      cell.reasonCode,
      explainReason(cell.reasonCode, t),
    ];
  });
}

export function hashRows(t: ReportText, model: ReportModel): CellInput[][] {
  return model.screenshots.map((cell, i): CellInput[] => [
    { lines: [String(i + 1)], numeric: true },
    `${cell.routeId} × ${cell.actorId}`,
    cell.screenshot.path,
    cell.screenshot.sha256,
    evidenceStatusText(t, model, cell),
  ]);
}

/** Summary bullet for a LEAK/BLOCKED cell. */
export function keyFindingText(t: ReportText, model: ReportModel, cell: RunCell): string {
  const route = routeOf(model, cell);
  const label = labelOutcome(cell.outcome, model.run.policyStatus);
  return `${label}: ${route.name} (${route.path}) × ${actorText(model, cell.actorId)}: ${actualText(
    t,
    cell,
    route.path,
  )}`;
}

/** Image size in CSS pixels that fits the box and keeps the aspect ratio. */
export function fitImage(
  evidence: Evidence,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxWidth / evidence.width, maxHeight / evidence.height);
  return {
    width: Math.max(1, Math.round(evidence.width * scale)),
    height: Math.max(1, Math.round(evidence.height * scale)),
  };
}
