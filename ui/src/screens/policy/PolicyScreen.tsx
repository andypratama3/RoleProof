import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { Icon } from '../../components/Icon';
import { errorMessage, getJson, putJson } from '../../lib/api';
import type { Expectation, PolicyDocument, PolicyStatus, PolicyUpdate } from '../../types';

interface RouteDraft {
  expect: Partial<Record<string, Expectation>>;
  marker: string;
}

/** Edits per route id. */
type Draft = Partial<Record<string, RouteDraft>>;

type SaveState =
  { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'failed'; message: string };

function toDraft(policy: PolicyDocument): Draft {
  const draft: Draft = {};
  for (const route of policy.routes) {
    draft[route.id] = { expect: { ...route.expect }, marker: route.evidence.marker ?? '' };
  }
  return draft;
}

function countChanges(policy: PolicyDocument, draft: Draft): number {
  let changes = 0;
  for (const route of policy.routes) {
    const edit = draft[route.id];
    if (!edit) continue;
    for (const actor of policy.actors) {
      if (edit.expect[actor.id] !== route.expect[actor.id]) changes += 1;
    }
    if (edit.marker !== (route.evidence.marker ?? '')) changes += 1;
  }
  return changes;
}

/**
 * Policy editor (PRD 12, F43): allow/deny per route x actor and the marker per route. Saving writes a
 * draft through PUT /api/policy; approval only happens with `roleproof approve` in a terminal.
 */
export function PolicyScreen() {
  const [policy, setPolicy] = useState<PolicyDocument | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadToken, setLoadToken] = useState(0);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });

  useEffect(() => {
    const controller = new AbortController();
    getJson<PolicyDocument>('/api/policy', controller.signal).then(
      (loaded) => {
        setPolicy(loaded);
        setDraft(toDraft(loaded));
        setLoadError(null);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      },
    );
    return () => controller.abort();
  }, [loadToken]);

  const changes = useMemo(() => (policy ? countChanges(policy, draft) : 0), [policy, draft]);
  const dirty = changes > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!policy) {
    return loadError === null ? (
      <p role="status" className="text-muted">
        Loading the policy…
      </p>
    ) : (
      <section role="alert" className="rounded-lg border border-leak bg-panel p-5">
        <h1 className="font-semibold">The policy could not be loaded</h1>
        <p className="mt-1 text-muted">{loadError}</p>
        <button
          type="button"
          onClick={() => setLoadToken((token) => token + 1)}
          className="mt-3 rounded-md border border-edge px-3 py-1.5 font-medium hover:bg-raised"
        >
          Try again
        </button>
      </section>
    );
  }

  const editRoute = (routeId: string, change: (route: RouteDraft) => RouteDraft) => {
    setDraft((current) => {
      const route = current[routeId];
      return route ? { ...current, [routeId]: change(route) } : current;
    });
    setSave({ kind: 'idle' });
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const update: PolicyUpdate = {
      routes: policy.routes.map((route) => {
        const edit = draft[route.id];
        const marker = edit ? edit.marker : (route.evidence.marker ?? '');
        return {
          id: route.id,
          expect: edit ? edit.expect : route.expect,
          marker: marker.trim() === '' ? null : marker,
        };
      }),
    };
    setSave({ kind: 'saving' });
    try {
      const saved = await putJson<PolicyDocument>('/api/policy', update);
      setPolicy(saved);
      setDraft(toDraft(saved));
      setSave({ kind: 'saved' });
    } catch (error) {
      setSave({ kind: 'failed', message: errorMessage(error) });
    }
  };

  const saving = save.kind === 'saving';

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <section
        aria-labelledby="policy-title"
        className="rounded-lg border border-line bg-panel p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 id="policy-title" className="text-2xl font-semibold tracking-tight">
            Policy
          </h1>
          <PolicyBadge status={policy.status} />
          <p className="text-sm text-muted" aria-live="polite">
            {dirty
              ? `Unsaved changes: ${changes}`
              : save.kind === 'saved'
                ? 'Saved as draft.'
                : 'No unsaved changes.'}
          </p>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <button
              type="button"
              onClick={() => {
                setPolicy(null);
                setLoadError(null);
                setDraft({});
                setSave({ kind: 'idle' });
                setLoadToken((token) => token + 1);
              }}
              disabled={dirty || saving}
              className="rounded-md border border-edge px-3 py-1.5 text-sm font-medium hover:bg-raised disabled:opacity-50"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(toDraft(policy));
                setSave({ kind: 'idle' });
              }}
              disabled={!dirty || saving}
              className="rounded-md border border-edge px-3 py-1.5 text-sm font-medium hover:bg-raised disabled:opacity-50"
            >
              Discard changes
            </button>
            <button
              type="submit"
              disabled={!dirty || saving}
              className="rounded-md border border-ink bg-ink px-4 py-1.5 text-sm font-semibold text-canvas hover:bg-muted disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save draft'}
            </button>
          </div>
        </div>
        <p className="mt-3 rounded-md border border-dashed border-edge px-3 py-2 text-sm">
          Saving creates a draft and voids approval. Approval is only possible with{' '}
          <code className="font-mono">roleproof approve</code> in an interactive terminal.
        </p>
        {save.kind === 'failed' && (
          <p
            role="alert"
            className="mt-3 rounded-md border-2 border-leak px-3 py-2 text-sm whitespace-pre-line"
          >
            <strong>Not saved:</strong> {save.message}
          </p>
        )}
      </section>

      <div className="max-h-[calc(100dvh-14rem)] min-h-48 scroll-pt-16 scroll-pl-36 overflow-auto rounded-lg border border-line bg-panel sm:scroll-pl-60">
        <table className="border-separate border-spacing-0 text-left text-sm">
          <caption className="sr-only">
            Expected access per route and actor, and the marker that proves a route opened
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky top-0 left-0 z-30 border-r border-b border-line bg-panel px-3 py-2 text-xs font-medium text-muted"
              >
                Route
              </th>
              {policy.actors.map((actor) => (
                <th
                  key={actor.id}
                  scope="col"
                  className="sticky top-0 z-20 border-b border-line bg-panel px-3 py-2 font-normal"
                >
                  <span className="block font-mono font-semibold">{actor.id}</span>
                  <span className="block text-xs text-muted">{actor.role}</span>
                </th>
              ))}
              <th
                scope="col"
                className="sticky top-0 z-20 border-b border-line bg-panel px-3 py-2 text-xs font-medium text-muted"
              >
                Marker
              </th>
            </tr>
          </thead>
          <tbody>
            {policy.routes.map((route) => {
              const edit = draft[route.id];
              if (!edit) return null;
              const markerChanged = edit.marker !== (route.evidence.marker ?? '');
              return (
                <tr key={route.id}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 w-36 max-w-36 min-w-36 border-r border-b border-line bg-panel px-3 py-2 font-normal sm:w-60 sm:max-w-60 sm:min-w-60"
                  >
                    <span className="block font-medium">{route.name}</span>
                    <span className="block font-mono text-xs break-all text-muted">
                      {route.path}
                    </span>
                    <span className="block text-xs text-muted">{route.kind}</span>
                  </th>
                  {policy.actors.map((actor) => {
                    const value = edit.expect[actor.id];
                    const changed = value !== route.expect[actor.id];
                    return (
                      <td
                        key={actor.id}
                        className={`border-b border-line px-2 py-2 ${changed ? 'bg-raised' : ''}`}
                      >
                        <ExpectToggle
                          label={`${actor.id} on ${route.name}${changed ? ', changed' : ''}`}
                          value={value}
                          onChange={(next) =>
                            editRoute(route.id, (current) => ({
                              ...current,
                              expect: { ...current.expect, [actor.id]: next },
                            }))
                          }
                        />
                      </td>
                    );
                  })}
                  <td
                    className={`border-b border-line px-3 py-2 ${markerChanged ? 'bg-raised' : ''}`}
                  >
                    <input
                      type="text"
                      value={edit.marker}
                      onChange={(event) => {
                        const marker = event.target.value;
                        editRoute(route.id, (current) => ({ ...current, marker }));
                      }}
                      aria-label={`Marker for ${route.name}${markerChanged ? ', changed' : ''}`}
                      placeholder="Text only visible with access"
                      spellCheck={false}
                      className="w-full min-w-56 rounded-md border border-edge bg-canvas px-2.5 py-1.5 text-ink placeholder:text-muted"
                    />
                    {route.evidence.canary !== undefined && (
                      <p className="mt-1 text-xs text-muted">
                        Canary <code className="font-mono">{route.evidence.canary}</code>
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </form>
  );
}

function PolicyBadge({ status }: { status: PolicyStatus }) {
  return status === 'approved' ? (
    <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-ok/60 bg-ok/10 px-2 py-0.5 text-sm font-semibold">
      <Icon name="check" className="size-4 text-ok" />
      Approved
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-dashed border-edge px-2 py-0.5 text-sm font-semibold">
      <Icon name="dash" className="size-4 text-muted" />
      Draft
    </span>
  );
}

interface ExpectToggleProps {
  label: string;
  value: Expectation | undefined;
  onChange(value: Expectation): void;
}

/** Allow/Deny as a native radio group: Tab reaches it, arrow keys switch. */
function ExpectToggle({ label, value, onChange }: ExpectToggleProps) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col items-start gap-1">
      <div className="inline-flex rounded-md border border-edge p-0.5">
        {(['allow', 'deny'] as const).map((option) => (
          <label
            key={option}
            className="flex items-center gap-1 rounded px-2.5 py-1 whitespace-nowrap text-muted has-checked:bg-raised has-checked:font-semibold has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-1 has-focus-visible:outline-ink"
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            {value === option && <Icon name="check" className="size-3.5" />}
            {option === 'allow' ? 'Allow' : 'Deny'}
          </label>
        ))}
      </div>
      {value === undefined && <span className="text-xs text-muted">Not set</span>}
    </div>
  );
}
