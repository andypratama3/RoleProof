import { useState, type KeyboardEvent } from 'react';
import { ModeLabel } from './components/ModeLabel';
import { useRunState, type RunStateView } from './hooks/useRunState';
import { CompareScreen } from './screens/compare/CompareScreen';
import { LiveScreen } from './screens/live/LiveScreen';
import { PolicyScreen } from './screens/policy/PolicyScreen';
import { RecordScreen } from './screens/record/RecordScreen';

const RECORD_MODE = new URLSearchParams(window.location.search).get('record') === '1';

export function App() {
  const view = useRunState();
  return RECORD_MODE ? <RecordScreen view={view} /> : <Workspace view={view} />;
}

type Tab = 'live' | 'policy' | 'compare';

const TAB_LABEL: Record<Tab, string> = { live: 'Live grid', policy: 'Policy', compare: 'Compare' };

function Workspace({ view }: { view: RunStateView }) {
  const { ui, run, inProgress, loadError, connection, replay, retry } = view;
  const [tab, setTab] = useState<Tab>('live');
  // Screens stay mounted once opened, so unsaved policy edits survive a tab switch.
  const [opened, setOpened] = useState<ReadonlySet<Tab>>(() => new Set<Tab>(['live']));

  const tabs: Tab[] = ['live'];
  if (ui?.features.policy) tabs.push('policy');
  if (ui?.features.compare) tabs.push('compare');
  const current = tabs.includes(tab) ? tab : 'live';

  const select = (next: Tab) => {
    setTab(next);
    setOpened((previous) => (previous.has(next) ? previous : new Set(previous).add(next)));
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1;
    const target =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index + last) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (target === null) return;
    event.preventDefault();
    select(tabs[target]);
    document.getElementById(`tab-${tabs[target]}`)?.focus();
  };

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-[100rem] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 sm:px-6">
          <p className="py-1 text-lg font-semibold tracking-tight">RoleProof</p>
          {tabs.length > 1 && (
            <div role="tablist" aria-label="Screens" className="flex gap-1">
              {tabs.map((id, index) => (
                <button
                  key={id}
                  id={`tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={id === current}
                  aria-controls={`panel-${id}`}
                  tabIndex={id === current ? 0 : -1}
                  onClick={() => select(id)}
                  onKeyDown={(event) => onTabKeyDown(event, index)}
                  className="rounded-md px-3 py-1.5 text-sm font-medium text-muted decoration-2 underline-offset-[0.45rem] hover:bg-raised hover:text-ink aria-selected:bg-raised aria-selected:text-ink aria-selected:underline"
                >
                  {TAB_LABEL[id]}
                </button>
              ))}
            </div>
          )}
          {(ui?.demo || ui?.mode === 'replay') && (
            <div className="ml-auto flex items-center gap-2">
              {ui.demo && <ModeLabel kind="DEMO" />}
              {ui.mode === 'replay' && <ModeLabel kind="REPLAY" />}
              {ui.demo && (
                <span className="hidden text-xs text-muted md:inline">
                  Demo app with intentionally planted access bugs.
                </span>
              )}
            </div>
          )}
        </div>
      </header>

      <div role="status" className="mx-auto max-w-[100rem] px-4 sm:px-6">
        {ui?.mode === 'live' && connection === 'reconnecting' && (
          <p className="mt-4 rounded-md border border-dashed border-edge px-3 py-2 text-sm">
            Live updates were interrupted. Reconnecting…
          </p>
        )}
      </div>

      <main className="mx-auto max-w-[100rem] px-4 py-5 sm:px-6">
        {!ui ? (
          loadError === null ? (
            <p role="status" className="text-muted">
              Loading the run state…
            </p>
          ) : (
            <section role="alert" className="rounded-lg border border-leak bg-panel p-5">
              <h1 className="font-semibold">RoleProof could not load the run state</h1>
              <p className="mt-1 text-muted">{loadError}</p>
              <button
                type="button"
                onClick={retry}
                className="mt-3 rounded-md border border-edge px-3 py-1.5 font-medium hover:bg-raised"
              >
                Try again
              </button>
            </section>
          )
        ) : (
          tabs
            .filter((id) => id === current || opened.has(id))
            .map((id) => (
              <div
                key={id}
                id={`panel-${id}`}
                role={tabs.length > 1 ? 'tabpanel' : undefined}
                aria-labelledby={tabs.length > 1 ? `tab-${id}` : undefined}
                hidden={id !== current}
              >
                {id === 'live' && (
                  <LiveScreen mode={ui.mode} run={run} inProgress={inProgress} replay={replay} />
                )}
                {id === 'policy' && <PolicyScreen />}
                {id === 'compare' && <CompareScreen routes={run?.routes ?? []} />}
              </div>
            ))
        )}
      </main>
    </div>
  );
}
