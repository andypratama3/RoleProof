import { useCallback, useEffect, useMemo, useState } from 'react';
import { errorMessage, getJson } from '../lib/api';
import type { CellEvent, RunCell, RunFile, UiState } from '../types';
import { useReducedMotion } from './useReducedMotion';

export type Connection = 'connecting' | 'open' | 'reconnecting';

export interface ReplayControl {
  /** Tested cells revealed so far. */
  shown: number;
  /** Tested cells in the saved run. */
  total: number;
  done: boolean;
  restart(): void;
}

export interface RunStateView {
  ui: UiState | null;
  /** The run as displayed: during a replay, tested cells that are not revealed yet are pending. */
  run: RunFile | null;
  /** True while results can still arrive: a live run that is running, or a replay still revealing. */
  inProgress: boolean;
  loadError: string | null;
  connection: Connection;
  replay: ReplayControl | null;
  retry(): void;
}

const REPLAY_STEP_MS = 150;
const RECONNECT_MIN_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;

/** What a tested cell looked like before the runner reached it. */
const UNTESTED = {
  verdict: null,
  outcome: 'NOT_TESTED',
  reasonCode: 'NOT_TESTED',
  httpStatus: null,
  finalPath: null,
  redirectChain: [],
  evidenceChannel: 'none',
  markerVisible: false,
  denyTextVisible: false,
  canaryInDom: false,
  canaryInNetwork: false,
  bodyInspection: 'skipped',
  blockedRequests: 0,
  errorMessage: null,
  durationMs: null,
  screenshot: null,
} satisfies Partial<RunCell>;

function parseData<T>(event: MessageEvent): T | null {
  try {
    return JSON.parse(String(event.data)) as T;
  } catch {
    return null;
  }
}

function applyCell(state: UiState | null, { runId, cell }: CellEvent): UiState | null {
  const run = state?.run;
  if (!state || !run || run.runId !== runId) return state;
  const cells = run.cells.slice();
  const index = cells.findIndex((c) => c.routeId === cell.routeId && c.actorId === cell.actorId);
  if (index === -1) cells.push(cell);
  else cells[index] = cell;
  return { ...state, run: { ...run, cells } };
}

/**
 * The single source of run data for every screen: loads /api/state, then follows /api/events in live
 * mode. In replay mode it reveals the saved run's tested cells one by one (instantly when the user
 * prefers reduced motion).
 */
export function useRunState(): RunStateView {
  const [ui, setUi] = useState<UiState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [connection, setConnection] = useState<Connection>('connecting');

  useEffect(() => {
    const controller = new AbortController();
    getJson<UiState>('/api/state', controller.signal).then(
      (state) => {
        setUi(state);
        setLoadError(null);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      },
    );
    return () => controller.abort();
  }, [loadAttempt]);

  const live = ui?.mode === 'live';
  useEffect(() => {
    if (!live) return;
    let source: EventSource | null = null;
    let retryTimer: number | undefined;
    let retryDelay = RECONNECT_MIN_MS;

    const connect = () => {
      const events = new EventSource('/api/events');
      source = events;
      events.onopen = () => {
        retryDelay = RECONNECT_MIN_MS;
        setConnection('open');
      };
      events.onerror = () => {
        setConnection('reconnecting');
        // While CONNECTING the browser retries by itself; a CLOSED source needs a new EventSource.
        if (events.readyState !== EventSource.CLOSED) return;
        retryTimer = window.setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, RECONNECT_MAX_MS);
      };
      // Sent on every (re)connect: replaces everything, so nothing missed while offline is lost.
      events.addEventListener('state', (event) => {
        const state = parseData<UiState>(event);
        if (state) setUi(state);
      });
      events.addEventListener('run', (event) => {
        const run = parseData<RunFile>(event);
        if (run) setUi((current) => (current ? { ...current, run } : current));
      });
      events.addEventListener('cell', (event) => {
        const update = parseData<CellEvent>(event);
        if (update) setUi((current) => applyCell(current, update));
      });
    };

    connect();
    return () => {
      source?.close();
      window.clearTimeout(retryTimer);
    };
  }, [live]);

  const reducedMotion = useReducedMotion();
  const replayRun = ui?.mode === 'replay' ? ui.run : null;
  const order = useMemo(
    () => replayRun?.cells.flatMap((cell, index) => (cell.verdict === null ? [] : [index])) ?? [],
    [replayRun],
  );
  const [shown, setShown] = useState(0);
  const [replayToken, setReplayToken] = useState(0);

  useEffect(() => {
    if (reducedMotion || order.length === 0) return;
    setShown(0);
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      setShown(count);
      if (count >= order.length) window.clearInterval(timer);
    }, REPLAY_STEP_MS);
    return () => window.clearInterval(timer);
  }, [order, reducedMotion, replayToken]);

  const restart = useCallback(() => {
    setShown(0);
    setReplayToken((token) => token + 1);
  }, []);

  const revealed = reducedMotion ? order.length : Math.min(shown, order.length);
  const run = useMemo(() => {
    if (!replayRun) return ui?.run ?? null;
    if (revealed >= order.length) return replayRun;
    const hidden = new Set(order.slice(revealed));
    return {
      ...replayRun,
      cells: replayRun.cells.map((cell, index) =>
        hidden.has(index) ? { ...cell, ...UNTESTED } : cell,
      ),
    };
  }, [ui, replayRun, order, revealed]);

  const replaying = replayRun !== null && revealed < order.length;
  return {
    ui,
    run,
    inProgress: replayRun ? replaying : run?.state === 'running',
    loadError,
    connection,
    replay: replayRun ? { shown: revealed, total: order.length, done: !replaying, restart } : null,
    retry: () => {
      setLoadError(null);
      setLoadAttempt((attempt) => attempt + 1);
    },
  };
}
