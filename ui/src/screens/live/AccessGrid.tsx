import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon, STATUS_ICON } from '../../components/Icon';
import { statusTone } from '../../components/StatusBadge';
import { cellKey } from '../../lib/format';
import { cellStatus, STATUS_LABEL, statusLabel } from '../../lib/outcome';
import type { CellStatus } from '../../lib/outcome';
import type { RunFile } from '../../types';

export interface CellRef {
  routeId: string;
  actorId: string;
}

interface AccessGridProps {
  run: RunFile;
  inProgress: boolean;
  onOpen(cell: CellRef): void;
  /** Case-insensitive substring of route name, path or id. */
  query: string;
  /** Hide routes without any finding (LEAK, BLOCKED, REVIEW). */
  onlyFindings: boolean;
}

const PAGE_ROWS = 5;
const IS_FINDING: Record<CellStatus, true | undefined> = {
  LEAK: true,
  BLOCKED: true,
  REVIEW: true,
  OK: undefined,
  NOT_TESTED: undefined,
  PENDING: undefined,
};

function matches(route: { id: string; name: string; path: string }, query: string): boolean {
  if (query === '') return true;
  const needle = query.toLowerCase();
  return (
    route.name.toLowerCase().includes(needle) ||
    route.path.toLowerCase().includes(needle) ||
    route.id.toLowerCase().includes(needle)
  );
}

/**
 * Routes x actors. One tab stop for the whole grid (roving tabindex): arrow keys, Home/End,
 * Ctrl+Home/End and PageUp/PageDown move between cells; Enter or Space opens the cell's detail.
 * The filter only changes which rows are rendered; the keyboard model stays the same.
 */
export function AccessGrid({ run, inProgress, onOpen, query, onlyFindings }: AccessGridProps) {
  const tableRef = useRef<HTMLTableElement>(null);
  const [active, setActive] = useState({ row: 0, col: 0 });
  const cells = useMemo(
    () => new Map(run.cells.map((cell) => [cellKey(cell.routeId, cell.actorId), cell])),
    [run.cells],
  );

  const visibleRoutes = useMemo(
    () =>
      run.routes.filter((route) => {
        if (!matches(route, query)) return false;
        if (!onlyFindings) return true;
        return run.actors.some((actor) => {
          const cell = cells.get(cellKey(route.id, actor.id));
          return cell !== undefined && IS_FINDING[cellStatus(cell, inProgress)] === true;
        });
      }),
    [run.routes, run.actors, cells, query, onlyFindings, inProgress],
  );

  const rows = visibleRoutes.length;
  const cols = run.actors.length;
  if (run.routes.length === 0 || cols === 0) {
    return (
      <p className="rounded-lg border border-line bg-panel p-4 text-muted">
        This run has no routes or actors to show.
      </p>
    );
  }
  if (rows === 0) {
    return (
      <p className="rounded-lg border border-dashed border-edge bg-panel p-4 text-muted">
        {onlyFindings && query === ''
          ? 'No route has a finding yet.'
          : `No route matches ${query === '' ? 'this filter' : `“${query}”`}.`}
      </p>
    );
  }

  const activeRow = Math.min(active.row, rows - 1);
  const activeCol = Math.min(active.col, cols - 1);
  const preliminary = run.policyStatus === 'preliminary';

  const focusCell = (row: number, col: number) => {
    const r = Math.max(0, Math.min(rows - 1, row));
    const c = Math.max(0, Math.min(cols - 1, col));
    setActive({ row: r, col: c });
    tableRef.current?.querySelector<HTMLElement>(`[data-row="${r}"][data-col="${c}"]`)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
    if (!(event.target instanceof HTMLElement)) return;
    const { row, col } = event.target.dataset;
    if (row === undefined || col === undefined) return;
    const r = Number(row);
    const c = Number(col);
    const jump = event.ctrlKey || event.metaKey;
    switch (event.key) {
      case 'ArrowUp':
        focusCell(r - 1, c);
        break;
      case 'ArrowDown':
        focusCell(r + 1, c);
        break;
      case 'ArrowLeft':
        focusCell(r, c - 1);
        break;
      case 'ArrowRight':
        focusCell(r, c + 1);
        break;
      case 'Home':
        focusCell(jump ? 0 : r, 0);
        break;
      case 'End':
        focusCell(jump ? rows - 1 : r, cols - 1);
        break;
      case 'PageUp':
        focusCell(r - PAGE_ROWS, c);
        break;
      case 'PageDown':
        focusCell(r + PAGE_ROWS, c);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <section aria-labelledby="grid-title" className="rounded-lg border border-line bg-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pt-3 pb-2">
        <h2 id="grid-title" className="font-semibold">
          Access grid
        </h2>
        <p className="text-xs text-muted">
          {rows === run.routes.length
            ? 'Arrow keys move between cells. Enter opens the evidence.'
            : `${rows} of ${run.routes.length} routes shown. Arrow keys move between cells.`}
        </p>
      </div>
      <div className="max-h-[calc(100dvh-10rem)] min-h-48 scroll-pt-16 scroll-pl-36 overflow-auto border-t border-line sm:scroll-pl-60">
        <table
          ref={tableRef}
          aria-labelledby="grid-title"
          onKeyDown={onKeyDown}
          className="min-w-full border-separate border-spacing-0 text-left"
        >
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky top-0 left-0 z-30 border-r border-b border-line bg-panel px-3 py-2 text-xs font-medium text-muted"
              >
                Route
              </th>
              {run.actors.map((actor) => (
                <th
                  key={actor.id}
                  scope="col"
                  className="sticky top-0 z-20 border-b border-line bg-panel px-3 py-2 font-normal"
                >
                  <span className="block font-mono text-sm font-semibold">{actor.id}</span>
                  <span className="block text-xs text-muted">{actor.role}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRoutes.map((route, r) => (
              <tr key={route.id}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 w-36 max-w-36 min-w-36 border-r border-line bg-panel px-3 py-2 font-normal sm:w-60 sm:max-w-60 sm:min-w-60"
                >
                  <span className="block font-medium">{route.name}</span>
                  <span className="block font-mono text-xs break-all text-muted">{route.path}</span>
                </th>
                {run.actors.map((actor, c) => {
                  // The contract guarantees one cell per route x actor.
                  const cell = cells.get(cellKey(route.id, actor.id));
                  if (!cell) return <td key={actor.id} />;
                  const status = cellStatus(cell, inProgress);
                  const tone = statusTone(status, run.policyStatus);
                  const quiet = status === 'NOT_TESTED' || status === 'PENDING';
                  return (
                    <td key={actor.id} className="p-1.5">
                      <button
                        type="button"
                        data-row={r}
                        data-col={c}
                        tabIndex={r === activeRow && c === activeCol ? 0 : -1}
                        aria-label={`${statusLabel(status, run.policyStatus)}. ${route.name} as ${actor.id}`}
                        onFocus={() =>
                          setActive((prev) =>
                            prev.row === r && prev.col === c ? prev : { row: r, col: c },
                          )
                        }
                        onClick={(event) => {
                          // Safari does not focus buttons on click; the dialog returns focus here.
                          event.currentTarget.focus();
                          onOpen({ routeId: route.id, actorId: actor.id });
                        }}
                        className={`flex min-h-12 w-full min-w-28 items-center gap-2 rounded-md border-2 px-2.5 py-1.5 transition-[filter,background-color] ${tone.box} ${
                          quiet ? 'hover:bg-raised' : 'hover:brightness-125'
                        }`}
                      >
                        {/* Keyed by status so a new result fades in. */}
                        <span key={status} className="flex animate-reveal items-center gap-2">
                          <Icon
                            name={STATUS_ICON[status]}
                            className={`size-4 shrink-0 ${tone.icon}`}
                          />
                          <span className="flex flex-col leading-tight">
                            <span className="text-sm font-semibold tracking-wide whitespace-nowrap">
                              {STATUS_LABEL[status]}
                            </span>
                            {preliminary && status !== 'PENDING' && (
                              <span className="text-[0.625rem] font-medium tracking-wider uppercase opacity-80">
                                Preliminary
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
