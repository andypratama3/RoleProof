import { useEffect, useState } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
import { errorMessage, getJson } from '../../lib/api';
import { formatDateTime, shortRunId } from '../../lib/format';
import type {
  CompareEntry,
  CompareGroup,
  CompareResult,
  PolicyStatus,
  RunCell,
  RunRoute,
  RunSummary,
} from '../../types';

const GROUPS: { id: CompareGroup; title: string; description: string }[] = [
  { id: 'fixed', title: 'Fixed', description: 'LEAK or BLOCKED before, OK now.' },
  { id: 'regressed', title: 'Regressed', description: 'OK before, LEAK or BLOCKED now.' },
  { id: 'changed', title: 'Changed', description: 'Any other change of outcome or reason.' },
  { id: 'new', title: 'New', description: 'Cells that only exist in the newer run.' },
  { id: 'removed', title: 'Removed', description: 'Cells that only exist in the older run.' },
];

interface Pair {
  base: string;
  head: string;
}

/** Compare two saved runs (PRD 12, F08): fixed, regressed, changed, new, removed and unchanged. */
export function CompareScreen({ routes }: { routes: RunRoute[] }) {
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [runsToken, setRunsToken] = useState(0);
  const [pair, setPair] = useState<Pair | null>(null);
  const [result, setResult] = useState<{ pair: Pair; data: CompareResult } | null>(null);
  const [compareError, setCompareError] = useState<{ pair: Pair; message: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getJson<RunSummary[]>('/api/runs', controller.signal).then(
      (list) => {
        setRuns(list);
        setRunsError(null);
        // Default: the second-latest run against the latest one (the list is oldest first).
        setPair((current) => {
          if (
            current &&
            list.some((run) => run.runId === current.base) &&
            list.some((run) => run.runId === current.head)
          ) {
            return current;
          }
          return list.length >= 2
            ? { base: list[list.length - 2].runId, head: list[list.length - 1].runId }
            : null;
        });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setRunsError(errorMessage(error));
      },
    );
    return () => controller.abort();
  }, [runsToken]);

  useEffect(() => {
    if (!pair || pair.base === pair.head) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ base: pair.base, head: pair.head });
    getJson<CompareResult>(`/api/compare?${query.toString()}`, controller.signal).then(
      (data) => setResult({ pair, data }),
      (error: unknown) => {
        if (!controller.signal.aborted) setCompareError({ pair, message: errorMessage(error) });
      },
    );
    return () => controller.abort();
  }, [pair]);

  if (runs === null) {
    return runsError === null ? (
      <p role="status" className="text-muted">
        Loading saved runs…
      </p>
    ) : (
      <section role="alert" className="rounded-lg border border-leak bg-panel p-5">
        <h1 className="font-semibold">The saved runs could not be loaded</h1>
        <p className="mt-1 text-muted">{runsError}</p>
        <button
          type="button"
          onClick={() => setRunsToken((token) => token + 1)}
          className="mt-3 rounded-md border border-edge px-3 py-1.5 font-medium hover:bg-raised"
        >
          Try again
        </button>
      </section>
    );
  }

  const data = result && result.pair === pair ? result.data : null;
  const failure = compareError && compareError.pair === pair ? compareError.message : null;
  // The runs may predate the routes of the run on screen, so the compare payload carries the union.
  const routeNames = new Map<string, string>(
    routes.map((route) => [route.id, route.name] as [string, string]),
  );
  for (const route of data?.routes ?? []) routeNames.set(route.id, route.name);
  // Unknown run (deleted between listing and selecting): never claim "approved" for it.
  const policyOf = (runId: string): PolicyStatus =>
    runs.find((run) => run.runId === runId)?.policyStatus ?? 'preliminary';

  return (
    <div className="space-y-5">
      {runsError !== null && (
        <p role="alert" className="rounded-md border border-leak bg-panel px-3 py-2 text-sm">
          <strong>Could not refresh the saved runs:</strong> {runsError}
        </p>
      )}
      <section
        aria-labelledby="compare-title"
        className="rounded-lg border border-line bg-panel p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 id="compare-title" className="text-2xl font-semibold tracking-tight">
            Compare runs
          </h1>
          <button
            type="button"
            onClick={() => setRunsToken((token) => token + 1)}
            className="rounded-md border border-edge px-3 py-1.5 text-sm font-medium hover:bg-raised"
          >
            Refresh list
          </button>
        </div>

        {runs.length < 2 || !pair ? (
          <p className="mt-3 text-muted">
            Compare needs at least two saved runs. Run RoleProof again after a fix, then compare.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <RunPicker
              label="Before (base)"
              runs={runs}
              value={pair.base}
              onChange={(base) => setPair({ ...pair, base })}
            />
            <RunPicker
              label="After (head)"
              runs={runs}
              value={pair.head}
              onChange={(head) => setPair({ ...pair, head })}
            />
          </div>
        )}
        {pair && pair.base === pair.head && (
          <p className="mt-3 text-sm">Pick two different runs to compare.</p>
        )}
        {pair &&
          (policyOf(pair.base) === 'preliminary' || policyOf(pair.head) === 'preliminary') && (
            <p className="mt-3 rounded-md border border-dashed border-edge px-3 py-2 text-sm">
              <strong>PRELIMINARY:</strong> at least one of these runs used a policy that was not
              approved, so its LEAK and BLOCKED results are not proven.
            </p>
          )}
      </section>

      {pair && pair.base !== pair.head && (
        <CompareBody
          data={data}
          failure={failure}
          routeNames={routeNames}
          basePolicy={policyOf(pair.base)}
          headPolicy={policyOf(pair.head)}
        />
      )}
    </div>
  );
}

interface RunPickerProps {
  label: string;
  runs: RunSummary[];
  value: string;
  onChange(runId: string): void;
}

function RunPicker({ label, runs, value, onChange }: RunPickerProps) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-md border border-edge bg-canvas px-2.5 py-2 text-ink"
      >
        {runs.map((run) => (
          <option key={run.runId} value={run.runId}>
            {`${shortRunId(run.runId)} · ${formatDateTime(run.startedAt)} · ${run.state}${
              run.policyStatus === 'preliminary' ? ' · PRELIMINARY' : ''
            }`}
          </option>
        ))}
      </select>
    </label>
  );
}

interface CompareBodyProps {
  data: CompareResult | null;
  failure: string | null;
  routeNames: Map<string, string>;
  basePolicy: PolicyStatus;
  headPolicy: PolicyStatus;
}

function CompareBody({ data, failure, routeNames, basePolicy, headPolicy }: CompareBodyProps) {
  if (failure !== null) {
    return (
      <p role="alert" className="rounded-lg border-2 border-leak bg-panel p-4">
        <strong>The comparison failed:</strong> {failure}
      </p>
    );
  }
  if (data === null) {
    return (
      <p role="status" className="text-muted">
        Comparing…
      </p>
    );
  }

  const tableProps = { routeNames, basePolicy, headPolicy };
  const unchanged = data.entries.filter((entry) => entry.group === 'unchanged');

  return (
    <div className="space-y-5">
      <ul aria-label="Cells per group" className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {[...GROUPS, { id: 'unchanged' as const, title: 'Unchanged' }].map((group) => (
          <li key={group.id}>
            {group.title}{' '}
            <span className="font-semibold tabular-nums">{data.counts[group.id]}</span>
          </li>
        ))}
      </ul>

      {GROUPS.map((group) => {
        const entries = data.entries.filter((entry) => entry.group === group.id);
        return (
          <section
            key={group.id}
            aria-labelledby={`group-${group.id}`}
            className="rounded-lg border border-line bg-panel"
          >
            <div className="flex flex-wrap items-baseline gap-x-3 px-4 py-3">
              <h2 id={`group-${group.id}`} className="font-semibold">
                {group.title} ({entries.length})
              </h2>
              <p className="text-sm text-muted">{group.description}</p>
            </div>
            {entries.length > 0 && <EntryTable entries={entries} {...tableProps} />}
          </section>
        );
      })}

      <details className="rounded-lg border border-line bg-panel">
        <summary className="rounded-lg px-4 py-3 font-semibold">
          Unchanged ({unchanged.length})
        </summary>
        {unchanged.length > 0 && <EntryTable entries={unchanged} {...tableProps} />}
      </details>
    </div>
  );
}

interface EntryTableProps {
  entries: CompareEntry[];
  routeNames: Map<string, string>;
  basePolicy: PolicyStatus;
  headPolicy: PolicyStatus;
}

function EntryTable({ entries, routeNames, basePolicy, headPolicy }: EntryTableProps) {
  return (
    <div className="overflow-x-auto border-t border-line">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">
              Route
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Actor
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Before
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              After
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={`${entry.routeId}/${entry.actorId}`} className="border-t border-line">
              <th scope="row" className="px-4 py-2 font-normal">
                <span className="block font-medium">
                  {routeNames.get(entry.routeId) ?? entry.routeId}
                </span>
                <span className="block font-mono text-xs text-muted">{entry.routeId}</span>
              </th>
              <td className="px-4 py-2 font-mono">{entry.actorId}</td>
              <td className="px-4 py-2">
                <Result cell={entry.before} policyStatus={basePolicy} />
              </td>
              <td className="px-4 py-2">
                <Result cell={entry.after} policyStatus={headPolicy} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Result({ cell, policyStatus }: { cell: RunCell | null; policyStatus: PolicyStatus }) {
  if (cell === null) return <span className="text-muted">Not in this run</span>;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <StatusBadge status={cell.outcome} policyStatus={policyStatus} />
      <code className="font-mono text-xs text-muted">{cell.reasonCode}</code>
    </span>
  );
}
