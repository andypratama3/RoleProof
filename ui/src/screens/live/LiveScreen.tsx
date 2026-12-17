import { useMemo, useRef, useState } from 'react';
import type { ReplayControl } from '../../hooks/useRunState';
import type { RunFile, UiState } from '../../types';
import { AccessGrid, type CellRef } from './AccessGrid';
import { CellDetail } from './CellDetail';
import { ReportPanel } from './ReportPanel';
import { RunSummary } from './RunSummary';

interface LiveScreenProps {
  mode: UiState['mode'];
  run: RunFile | null;
  inProgress: boolean;
  replay: ReplayControl | null;
}

const FINDING_OUTCOMES: Record<string, true> = { LEAK: true, BLOCKED: true, REVIEW: true };

export function LiveScreen({ mode, run, inProgress, replay }: LiveScreenProps) {
  const [selected, setSelected] = useState<CellRef | null>(null);
  const [query, setQuery] = useState('');
  const [onlyFindings, setOnlyFindings] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // routes x actors in run order, restricted to actual findings.
  const findings = useMemo(
    () => run?.cells.filter((cell) => FINDING_OUTCOMES[cell.outcome] === true) ?? [],
    [run],
  );

  if (!run) {
    return (
      <section className="rounded-lg border border-line bg-panel p-6">
        <h1 className="text-xl font-semibold">
          {mode === 'replay' ? 'Nothing to replay' : 'Waiting for a run'}
        </h1>
        <p className="mt-2 text-muted">
          {mode === 'replay' ? (
            'This replay has no run data.'
          ) : (
            <>
              The grid fills in as soon as <code className="font-mono">roleproof run --live</code>{' '}
              starts testing.
            </>
          )}
        </p>
      </section>
    );
  }

  // Looked up on every render, so an open detail follows live updates of its cell.
  const route = selected && run.routes.find((r) => r.id === selected.routeId);
  const actor = selected && run.actors.find((a) => a.id === selected.actorId);
  const cell =
    selected &&
    run.cells.find((c) => c.routeId === selected.routeId && c.actorId === selected.actorId);

  const openNextFinding = () => {
    if (findings.length === 0) return;
    const index = selected
      ? findings.findIndex(
          (item) => item.routeId === selected.routeId && item.actorId === selected.actorId,
        )
      : -1;
    const next = findings[(index + 1) % findings.length];
    setSelected({ routeId: next.routeId, actorId: next.actorId });
  };

  return (
    <div className="space-y-5">
      <RunSummary run={run} mode={mode} inProgress={inProgress} replay={replay} />

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-panel px-4 py-3">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-medium text-muted">
          Filter routes
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query !== '') {
                event.preventDefault();
                setQuery('');
              }
            }}
            placeholder="Name, path or id"
            className="rounded-md border border-edge bg-canvas px-2.5 py-1.5 text-sm text-ink placeholder:text-muted"
          />
        </label>
        <label className="flex items-center gap-2 pb-1.5 text-sm">
          <input
            type="checkbox"
            checked={onlyFindings}
            onChange={(event) => setOnlyFindings(event.target.checked)}
            className="size-4 accent-ink"
          />
          Only routes with a finding
        </label>
        <button
          type="button"
          onClick={openNextFinding}
          disabled={findings.length === 0}
          className="rounded-md border border-edge px-3 py-1.5 text-sm font-medium hover:bg-raised disabled:opacity-50"
        >
          {selected ? 'Next finding' : 'Open first finding'}
          {findings.length > 0 && (
            <span className="ml-1.5 text-muted tabular-nums">{findings.length}</span>
          )}
        </button>
      </div>

      <AccessGrid
        run={run}
        inProgress={inProgress}
        onOpen={setSelected}
        query={query.trim()}
        onlyFindings={onlyFindings}
      />
      <ReportPanel runId={run.runId} disabled={inProgress} />
      <Limitations items={run.limitations} />
      {route && actor && cell && (
        <CellDetail
          key={`${route.id}/${actor.id}`}
          run={run}
          route={route}
          actor={actor}
          cell={cell}
          inProgress={inProgress}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function Limitations({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <p className="px-1 text-sm text-muted">No limitations were recorded for this run.</p>;
  }
  return (
    <details className="rounded-lg border border-line bg-panel">
      <summary className="rounded-lg px-4 py-3 font-semibold">Limitations ({items.length})</summary>
      <ul className="list-disc space-y-1 px-4 pb-4 pl-9 text-sm text-muted">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </details>
  );
}
