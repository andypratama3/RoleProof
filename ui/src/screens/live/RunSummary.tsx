import { Icon, STATUS_ICON } from '../../components/Icon';
import { ModeLabel } from '../../components/ModeLabel';
import { STATUS_COLOR } from '../../components/StatusBadge';
import type { ReplayControl } from '../../hooks/useRunState';
import { useNow } from '../../hooks/useNow';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  elapsedMs,
  formatDateTime,
  formatElapsed,
  recordedMs,
  shortRunId,
  STATE_TEXT,
} from '../../lib/format';
import { countStatuses, OUTCOME_ORDER, STATUS_LABEL, testedCount } from '../../lib/outcome';
import type { RunFile, UiState } from '../../types';

interface RunSummaryProps {
  run: RunFile;
  mode: UiState['mode'];
  inProgress: boolean;
  replay: ReplayControl | null;
}

/** Header of the live grid: product, run, state, elapsed time, progress and counts per outcome. */
export function RunSummary({ run, mode, inProgress, replay }: RunSummaryProps) {
  const now = useNow(mode === 'live' && run.state === 'running');
  const reducedMotion = useReducedMotion();
  const tested = testedCount(run.cells);
  const total = run.cells.length;
  const counts = countStatuses(run.cells, inProgress);
  const preliminary = run.policyStatus === 'preliminary';
  const state = replay && !replay.done ? 'Replaying' : STATE_TEXT[run.state];
  const elapsed = formatElapsed(replay ? recordedMs(run) : elapsedMs(run, now));

  return (
    <section
      aria-labelledby="run-title"
      className="rounded-lg border border-line bg-panel p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 id="run-title" className="text-2xl font-semibold tracking-tight">
          {run.product}
        </h1>
        {preliminary && <ModeLabel kind="PRELIMINARY" />}
      </div>

      <p className="mt-1 text-muted">
        <span className="font-semibold text-ink">{state}</span>
        <span aria-hidden="true"> · </span>
        {replay ? 'Recorded duration' : 'Elapsed'}{' '}
        <span className="font-semibold text-ink tabular-nums">{elapsed}</span>
      </p>
      <p role="status" className="sr-only">
        {`Run ${state.toLowerCase()}`}
      </p>

      {preliminary && (
        <p className="mt-3 rounded-md border border-dashed border-edge px-3 py-2 text-sm">
          <strong>PRELIMINARY:</strong> policy not approved — LEAK and BLOCKED are not proven.
          Approve the policy with <code className="font-mono">roleproof approve</code> in a
          terminal, then run again.
        </p>
      )}
      {run.state === 'cancelled' && !inProgress && (
        <p className="mt-3 text-sm">
          The run was cancelled. Cells it did not reach are listed as NOT TESTED.
        </p>
      )}
      {run.state === 'failed' && !inProgress && (
        <p className="mt-3 text-sm">
          The run failed before it finished. Check the terminal output; untested cells are listed as
          NOT TESTED.
        </p>
      )}
      {replay && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <p>
            Replay of a saved run, not a live test.{' '}
            {reducedMotion
              ? 'All results are shown at once because reduced motion is on.'
              : `${replay.shown} of ${replay.total} results shown.`}
          </p>
          <button
            type="button"
            onClick={replay.restart}
            className="rounded-md border border-edge px-3 py-1 font-medium hover:bg-raised"
          >
            Restart replay
          </button>
        </div>
      )}

      <div className="mt-4 flex items-center gap-3">
        <div
          role="progressbar"
          aria-label="Cells tested"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={tested}
          aria-valuetext={`${tested} of ${total} cells tested`}
          className="h-2 flex-1 overflow-hidden rounded-full bg-canvas"
        >
          <div
            className="h-full rounded-full bg-ink/70 transition-[width] duration-300"
            style={{ width: `${total === 0 ? 0 : (tested / total) * 100}%` }}
          />
        </div>
        <p className="text-sm whitespace-nowrap tabular-nums">
          <span className="font-semibold">
            {tested}/{total}
          </span>{' '}
          tested
        </p>
      </div>

      <ul aria-label="Results per outcome" className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {OUTCOME_ORDER.map((outcome) => (
          <li key={outcome} className="flex items-center gap-1.5">
            <Icon name={STATUS_ICON[outcome]} className={`size-4 ${STATUS_COLOR[outcome]}`} />
            {STATUS_LABEL[outcome]}
            <span className="font-semibold tabular-nums">{counts[outcome]}</span>
          </li>
        ))}
        {inProgress && (
          <li className="flex items-center gap-1.5 text-muted">
            <Icon name={STATUS_ICON.PENDING} className="size-4" />
            {STATUS_LABEL.PENDING}
            <span className="font-semibold tabular-nums">{counts.PENDING}</span>
          </li>
        )}
      </ul>

      <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-line pt-3 text-xs text-muted">
        <div className="flex gap-1.5">
          <dt>Run</dt>
          <dd className="font-mono text-ink" title={run.runId}>
            {shortRunId(run.runId)}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Started</dt>
          <dd className="text-ink">{formatDateTime(run.startedAt)}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Target</dt>
          <dd className="font-mono text-ink">{run.targetOrigin}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Commit</dt>
          <dd className="font-mono text-ink">
            {run.git.commit === null ? 'none' : run.git.commit.slice(0, 7)}
            {run.git.dirty ? ' (uncommitted changes)' : ''}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt>RoleProof</dt>
          <dd className="font-mono text-ink">{run.toolVersion}</dd>
        </div>
      </dl>
    </section>
  );
}
