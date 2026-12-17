import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon, STATUS_ICON } from '../../components/Icon';
import { ModeLabel } from '../../components/ModeLabel';
import { STATUS_COLOR, statusTone } from '../../components/StatusBadge';
import { useNow } from '../../hooks/useNow';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { RunStateView } from '../../hooks/useRunState';
import { cellKey, elapsedMs, formatElapsed, recordedMs, STATE_TEXT } from '../../lib/format';
import {
  cellStatus,
  countStatuses,
  OUTCOME_ORDER,
  STATUS_LABEL,
  testedCount,
} from '../../lib/outcome';
import type { RunCell, RunFile, UiState } from '../../types';

/** Logical 9:16 canvas of a phone video (PRD 12, record mode). */
const CANVAS_WIDTH = 1080;
const CANVAS_HEIGHT = 1920;
const ROUTES_PER_PAGE = 6;
const ACTORS_PER_PAGE = 5;
const PAGE_MS = 4000;
/** How long the page with the first LEAK stays before paging resumes. */
const LEAK_HOLD_MS = 8000;
const NEXT_KEYS = ['PageDown', 'ArrowDown', 'ArrowRight', ' '];
const PREVIOUS_KEYS = ['PageUp', 'ArrowUp', 'ArrowLeft'];

function subscribeResize(onChange: () => void): () => void {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

/**
 * `?record=1`: a 1080x1920 canvas scaled to fit the window (letterboxed). The TikTok safe areas stay
 * empty: 220 px at the top, 360 px at the bottom and 160 px on the right. No controls, no file paths,
 * no secrets.
 */
export function RecordScreen({ view }: { view: RunStateView }) {
  const scale = useSyncExternalStore(subscribeResize, () =>
    Math.min(window.innerWidth / CANVAS_WIDTH, window.innerHeight / CANVAS_HEIGHT),
  );
  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden bg-letterbox">
      <div
        className="relative shrink-0"
        style={{ width: CANVAS_WIDTH * scale, height: CANVAS_HEIGHT * scale }}
      >
        <div
          className="absolute top-0 left-0 origin-top-left overflow-hidden bg-canvas text-ink"
          style={{ width: CANVAS_WIDTH, height: CANVAS_HEIGHT, transform: `scale(${scale})` }}
        >
          <main className="absolute top-[220px] right-[160px] bottom-[360px] left-[40px] flex flex-col gap-[16px]">
            <RecordContent view={view} />
          </main>
        </div>
      </div>
    </div>
  );
}

function RecordContent({ view }: { view: RunStateView }) {
  const { ui, run, inProgress, loadError, replay } = view;
  const demo = ui?.demo === true;
  const replayMode = ui?.mode === 'replay';
  const preliminary = run?.policyStatus === 'preliminary';

  return (
    <>
      {(demo || replayMode || preliminary) && (
        <div className="flex flex-wrap gap-[16px]">
          {demo && <ModeLabel kind="DEMO" size="xl" />}
          {replayMode && <ModeLabel kind="REPLAY" size="xl" />}
          {preliminary && <ModeLabel kind="PRELIMINARY" size="xl" />}
        </div>
      )}
      {ui && run ? (
        <RecordRun
          run={run}
          mode={ui.mode}
          inProgress={inProgress}
          replaying={replay !== null && !replay.done}
        />
      ) : (
        <p className="m-auto text-center text-[40px] text-muted">
          {loadError !== null
            ? `RoleProof cannot load the run: ${loadError}`
            : !ui
              ? 'Loading…'
              : ui.mode === 'replay'
                ? 'There is no run to replay.'
                : 'Waiting for the run to start…'}
        </p>
      )}
    </>
  );
}

interface RecordRunProps {
  run: RunFile;
  mode: UiState['mode'];
  inProgress: boolean;
  replaying: boolean;
}

function RecordRun({ run, mode, inProgress, replaying }: RecordRunProps) {
  const reducedMotion = useReducedMotion();
  const now = useNow(mode === 'live' && run.state === 'running');
  const routePages = Math.max(1, Math.ceil(run.routes.length / ROUTES_PER_PAGE));
  const actorPages = Math.max(1, Math.ceil(run.actors.length / ACTORS_PER_PAGE));
  const pageCount = routePages * actorPages;
  const [paging, setPaging] = useState({ page: 0, hold: false });
  const [spotlight, setSpotlight] = useState<string | null>(null);

  // The first LEAK keeps the spotlight until it is gone (another run, or a restarted replay).
  const leaks = run.cells.filter((cell) => cellStatus(cell, inProgress) === 'LEAK');
  const earliest = leaks.reduce<RunCell | null>(
    (first, cell) => (first === null || cell.timestamp < first.timestamp ? cell : first),
    null,
  );
  const kept =
    spotlight !== null && leaks.some((cell) => cellKey(cell.routeId, cell.actorId) === spotlight);
  const nextSpotlight = kept ? spotlight : earliest && cellKey(earliest.routeId, earliest.actorId);
  if (nextSpotlight !== spotlight) {
    // Adjusting state while rendering: jump to the page of a new first LEAK and hold it there.
    setSpotlight(nextSpotlight);
    if (earliest && !kept) {
      const row = run.routes.findIndex((route) => route.id === earliest.routeId);
      const col = run.actors.findIndex((actor) => actor.id === earliest.actorId);
      setPaging({
        page:
          Math.floor(Math.max(col, 0) / ACTORS_PER_PAGE) * routePages +
          Math.floor(Math.max(row, 0) / ROUTES_PER_PAGE),
        hold: true,
      });
    }
  }

  useEffect(() => {
    if (pageCount <= 1 || reducedMotion) return;
    const timer = window.setTimeout(
      () => setPaging((current) => ({ page: (current.page + 1) % pageCount, hold: false })),
      paging.hold ? LEAK_HOLD_MS : PAGE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [paging, pageCount, reducedMotion]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = NEXT_KEYS.includes(event.key) ? 1 : PREVIOUS_KEYS.includes(event.key) ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      setPaging((current) => ({
        page: (current.page + step + pageCount) % pageCount,
        hold: false,
      }));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pageCount]);

  const page = paging.page % pageCount;
  const routeStart = (page % routePages) * ROUTES_PER_PAGE;
  const actorStart = Math.floor(page / routePages) * ACTORS_PER_PAGE;
  const routes = run.routes.slice(routeStart, routeStart + ROUTES_PER_PAGE);
  const actors = run.actors.slice(actorStart, actorStart + ACTORS_PER_PAGE);
  const cells = new Map(run.cells.map((cell) => [cellKey(cell.routeId, cell.actorId), cell]));
  const columns = { gridTemplateColumns: `repeat(${actors.length}, minmax(0, 1fr))` };

  const tested = testedCount(run.cells);
  const counts = countStatuses(run.cells, inProgress);
  const preliminary = run.policyStatus === 'preliminary';
  const elapsed = formatElapsed(mode === 'replay' ? recordedMs(run) : elapsedMs(run, now));
  // Page indicator; under reduced motion it is the only hint that more rows exist.
  let pageText = '';
  if (routePages > 1) {
    pageText += ` · Routes ${routeStart + 1}–${routeStart + routes.length} of ${run.routes.length}`;
  }
  if (actorPages > 1) {
    pageText += ` · Actors ${actorStart + 1}–${actorStart + actors.length} of ${run.actors.length}`;
  }
  const leakCell = nextSpotlight === null ? undefined : cells.get(nextSpotlight);
  const leakRoute = leakCell && run.routes.find((route) => route.id === leakCell.routeId);
  const leakActor = leakCell && run.actors.find((actor) => actor.id === leakCell.actorId);

  return (
    <>
      <div>
        <h1 className="truncate text-[52px] leading-tight font-bold tracking-tight">
          {run.product}
        </h1>
        <p className="text-[32px] leading-snug text-muted">
          <span className="font-semibold text-ink">
            {replaying ? 'Replaying' : STATE_TEXT[run.state]}
          </span>
          {' · '}
          <span className="tabular-nums">{elapsed}</span>
          {' · '}
          <span className="tabular-nums">
            {tested}/{run.cells.length}
          </span>{' '}
          tested{pageText}
        </p>
      </div>

      <div className="h-[12px] shrink-0 overflow-hidden rounded-full bg-panel">
        <div
          className="h-full rounded-full bg-ink/70 transition-[width] duration-300"
          style={{ width: `${run.cells.length === 0 ? 0 : (tested / run.cells.length) * 100}%` }}
        />
      </div>

      <ul className="flex flex-wrap gap-x-[28px] gap-y-[4px] text-[32px] leading-snug">
        {OUTCOME_ORDER.filter((outcome) => outcome !== 'NOT_TESTED' || counts.NOT_TESTED > 0).map(
          (outcome) => (
            <li key={outcome} className="flex items-center gap-[10px]">
              <Icon
                name={STATUS_ICON[outcome]}
                className={`size-[30px] shrink-0 ${STATUS_COLOR[outcome]}`}
              />
              {STATUS_LABEL[outcome]}
              <span className="font-bold tabular-nums">{counts[outcome]}</span>
            </li>
          ),
        )}
      </ul>

      <div className="flex min-h-0 flex-1 flex-col gap-[8px]">
        <div className="grid shrink-0 gap-[8px]" style={columns}>
          {actors.map((actor) => (
            <p key={actor.id} className="truncate text-center font-mono text-[32px] text-muted">
              {actor.id}
            </p>
          ))}
        </div>
        <div
          className="grid min-h-0 flex-1 gap-[8px]"
          style={{ gridTemplateRows: `repeat(${Math.max(routes.length, 1)}, minmax(0, 1fr))` }}
        >
          {routes.map((route) => (
            <div key={route.id} className="flex min-h-0 flex-col gap-[4px]">
              <p className="flex min-w-0 items-baseline gap-[14px] text-[32px] leading-[1.1]">
                <span className="min-w-0 truncate font-semibold">{route.name}</span>
                <span className="min-w-0 shrink-[4] truncate font-mono text-muted">
                  {route.path}
                </span>
              </p>
              <div className="grid min-h-0 flex-1 gap-[8px]" style={columns}>
                {actors.map((actor) => {
                  const key = cellKey(route.id, actor.id);
                  const cell = cells.get(key);
                  if (!cell) return <div key={actor.id} />;
                  const status = cellStatus(cell, inProgress);
                  const tone = statusTone(status, run.policyStatus);
                  return (
                    <div
                      key={actor.id}
                      className={`flex min-h-0 items-center justify-center rounded-[14px] border-[3px] px-[6px] text-center text-[32px] leading-[1.05] font-semibold transition-shadow duration-300 ${tone.box} ${
                        key === nextSpotlight
                          ? 'ring-[6px] ring-ink ring-offset-[4px] ring-offset-canvas'
                          : ''
                      }`}
                    >
                      <span key={status} className="animate-reveal">
                        <Icon
                          name={STATUS_ICON[status]}
                          className={`mr-[8px] inline-block size-[30px] align-[-4px] ${tone.icon}`}
                        />
                        {STATUS_LABEL[status]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="h-[190px] shrink-0">
        {leakCell && leakRoute && leakActor ? (
          <div className="flex h-full animate-callout flex-col justify-center gap-[6px] rounded-[20px] border-[4px] border-leak bg-panel px-[28px]">
            <div className="flex items-center justify-between gap-[16px]">
              <p className="text-[44px] leading-tight font-bold">Expected: DENY</p>
              <p className="flex items-center gap-[8px] text-[32px] font-bold text-leak">
                <Icon name={STATUS_ICON.LEAK} className="size-[32px]" />
                {preliminary ? 'LEAK (PRELIMINARY)' : 'LEAK'}
              </p>
            </div>
            <p className="text-[44px] leading-tight font-bold text-leak">Actual: OPEN</p>
            <p className="truncate text-[32px] text-muted">
              <span className="font-semibold text-ink">{leakRoute.name}</span>{' '}
              <span className="font-mono">{leakRoute.path}</span> · as{' '}
              <span className="font-mono text-ink">{leakActor.id}</span>
            </p>
          </div>
        ) : (
          !inProgress &&
          tested > 0 && (
            <p className="flex h-full items-center gap-[16px] rounded-[20px] border-[3px] border-ok/60 bg-panel px-[28px] text-[36px] font-semibold">
              <Icon name={STATUS_ICON.OK} className="size-[40px] shrink-0 text-ok" />
              {`No LEAK in ${tested} tested cells${preliminary ? ' (PRELIMINARY)' : ''}`}
            </p>
          )
        )}
      </div>
    </>
  );
}
