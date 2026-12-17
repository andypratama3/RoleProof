import { useId, useState, type ReactNode } from 'react';
import { CopyButton } from '../../components/CopyButton';
import { Dialog } from '../../components/Dialog';
import { Icon } from '../../components/Icon';
import { StatusBadge } from '../../components/StatusBadge';
import { formatDateTime } from '../../lib/format';
import { CHANNEL_TEXT, cellStatus, explainReason, VERDICT_TEXT } from '../../lib/outcome';
import type { Actor, RunCell, RunFile, RunRoute } from '../../types';

interface CellDetailProps {
  run: RunFile;
  route: RunRoute;
  actor: Actor;
  cell: RunCell;
  inProgress: boolean;
  onClose(): void;
}

/** Evidence of one cell: expectation, verdict, outcome, reason and every recorded observation. */
export function CellDetail({ run, route, actor, cell, inProgress, onClose }: CellDetailProps) {
  const titleId = useId();
  const status = cellStatus(cell, inProgress);
  const preliminary = run.policyStatus === 'preliminary';

  return (
    <Dialog labelledBy={titleId} onClose={onClose}>
      <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-panel px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-semibold">
            {route.name} <span className="font-normal text-muted">as</span>{' '}
            <span className="font-mono">{actor.id}</span>{' '}
            <span className="text-base font-normal text-muted">({actor.role})</span>
          </h2>
          <p className="font-mono text-sm break-all text-muted">{route.path}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex shrink-0 items-center gap-1.5 rounded-md border border-edge px-3 py-1.5 text-sm font-medium hover:bg-raised"
        >
          <Icon name="cross" className="size-4" />
          Close
        </button>
      </header>

      <div className="space-y-6 px-5 py-5">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Fact label="Expected">
            <span className="text-lg font-semibold">
              {cell.expected === null ? 'No expectation' : cell.expected.toUpperCase()}
            </span>
          </Fact>
          <Fact label="Verdict">
            {cell.verdict === null ? (
              <span className="text-lg font-semibold text-muted">Not tested</span>
            ) : (
              <>
                <span className="text-lg font-semibold">{cell.verdict}</span>
                <span className="block text-sm text-muted">{VERDICT_TEXT[cell.verdict]}</span>
              </>
            )}
          </Fact>
          <Fact label="Outcome">
            <StatusBadge status={status} policyStatus={run.policyStatus} />
          </Fact>
        </dl>

        {preliminary && (status === 'LEAK' || status === 'BLOCKED') && (
          <p className="rounded-md border border-dashed border-edge px-3 py-2 text-sm">
            <strong>PRELIMINARY:</strong> the policy is not approved, so this {status} is not a
            proven finding.
          </p>
        )}

        {status === 'PENDING' ? (
          <p className="text-muted">
            Waiting: the runner has not reached this cell yet. This view updates when the result
            arrives.
          </p>
        ) : (
          <>
            <section aria-labelledby={`${titleId}-reason`}>
              <h3 id={`${titleId}-reason`} className="mb-2 font-semibold">
                Reason
              </h3>
              <ul className="space-y-1.5">
                {explainReason(cell.reasonCode).map((part) => (
                  <li key={part.code}>
                    <code className="font-mono text-sm font-semibold">{part.code}</code>
                    <span className="text-muted"> — {part.text}</span>
                  </li>
                ))}
              </ul>
            </section>

            {cell.verdict === null ? (
              <p className="text-sm text-muted">
                This cell was not tested, so there is no evidence to show.
              </p>
            ) : (
              <section aria-labelledby={`${titleId}-evidence`}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 id={`${titleId}-evidence`} className="font-semibold">
                    Evidence
                  </h3>
                  <CopyButton
                    label="Copy as text"
                    description="Copy this cell's evidence as plain text"
                    text={() => evidenceText(run, route, actor, cell)}
                  />
                </div>
                <dl className="grid grid-cols-[minmax(9rem,max-content)_1fr] gap-x-4 gap-y-1.5 text-sm">
                  <Row label="Evidence channel">{CHANNEL_TEXT[cell.evidenceChannel]}</Row>
                  <Row label="HTTP status">{cell.httpStatus ?? 'No response'}</Row>
                  <Row label="Final path">
                    {cell.finalPath === null ? (
                      'None'
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <code className="font-mono break-all">{cell.finalPath}</code>
                        <CopyButton
                          label="Copy"
                          description="Copy the final path"
                          text={() => cell.finalPath ?? ''}
                        />
                      </span>
                    )}
                  </Row>
                  <Row label="Redirect chain">
                    {cell.redirectChain.length === 0 ? (
                      'No redirects'
                    ) : (
                      <ol className="list-decimal space-y-0.5 pl-5">
                        {cell.redirectChain.map((hop, index) => (
                          <li key={index}>
                            <code className="font-mono break-all">{hop}</code>
                          </li>
                        ))}
                      </ol>
                    )}
                  </Row>
                  <Row label="Marker visible">{yesNo(cell.markerVisible)}</Row>
                  <Row label="Deny text visible">{yesNo(cell.denyTextVisible)}</Row>
                  <Row label="Canary in page">{yesNo(cell.canaryInDom)}</Row>
                  <Row label="Canary in network">{yesNo(cell.canaryInNetwork)}</Row>
                  <Row label="Body inspection">{cell.bodyInspection}</Row>
                  <Row label="Blocked requests">{cell.blockedRequests}</Row>
                  <Row label="Duration">
                    {cell.durationMs === null
                      ? 'Not measured'
                      : cell.durationMs < 1000
                        ? `${Math.round(cell.durationMs)} ms`
                        : `${(cell.durationMs / 1000).toFixed(1)} s`}
                  </Row>
                  <Row label="Recorded at">{formatDateTime(cell.timestamp)}</Row>
                </dl>
              </section>
            )}

            {cell.errorMessage !== null && (
              <section aria-labelledby={`${titleId}-error`}>
                <h3 id={`${titleId}-error`} className="mb-2 font-semibold">
                  Error message
                </h3>
                <pre className="max-h-48 overflow-auto rounded-md border border-line bg-canvas p-3 font-mono text-sm break-words whitespace-pre-wrap">
                  {cell.errorMessage}
                </pre>
              </section>
            )}

            {cell.verdict !== null && (
              <section aria-labelledby={`${titleId}-screenshot`}>
                <h3 id={`${titleId}-screenshot`} className="mb-2 font-semibold">
                  Screenshot
                </h3>
                {cell.screenshot === null ? (
                  <p className="text-sm text-muted">No screenshot was captured for this cell.</p>
                ) : (
                  <Screenshot
                    key={cell.screenshot.path}
                    src={`/api/evidence/${encodeURIComponent(run.runId)}/${cell.screenshot.path
                      .split('/')
                      .map(encodeURIComponent)
                      .join('/')}`}
                    alt={`Screenshot of ${route.name} (${route.path}) opened as ${actor.id}`}
                    sha256={cell.screenshot.sha256}
                  />
                )}
              </section>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-md border border-line bg-canvas/40 px-3 py-2">
      <dt className="text-xs font-medium tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-1">{children}</dd>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

function yesNo(value: boolean): string {
  return value ? 'Yes' : 'No';
}

function Screenshot({ src, alt, sha256 }: { src: string; alt: string; sha256: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="space-y-2">
      {failed ? (
        <p className="rounded-md border border-dashed border-edge p-4 text-sm text-muted">
          The screenshot could not be loaded.
        </p>
      ) : (
        <a href={src} target="_blank" rel="noreferrer" className="block rounded-md">
          <img
            src={src}
            alt={alt}
            onError={() => setFailed(true)}
            className="h-auto w-full rounded-md border border-line bg-canvas"
          />
        </a>
      )}
      <figcaption className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span>
          SHA-256 <code className="font-mono break-all text-ink">{sha256}</code>
        </span>
        <CopyButton
          label="Copy hash"
          description="Copy the screenshot SHA-256"
          text={() => sha256}
        />
        {!failed && <span> · Select the image to open it full size in a new tab.</span>}
      </figcaption>
    </figure>
  );
}

/** Plain-text evidence, safe to paste into a ticket or a chat: ids and recorded values only. */
function evidenceText(run: RunFile, route: RunRoute, actor: Actor, cell: RunCell): string {
  const lines = [
    `Run ${run.runId}`,
    `Route ${route.id} (${route.name}) ${route.path}`,
    `Actor ${actor.id} (${actor.role})`,
    `Expected ${cell.expected ?? 'none'}`,
    `Verdict ${cell.verdict ?? 'not tested'}`,
    `Outcome ${cell.outcome}${run.policyStatus === 'preliminary' ? ' (PRELIMINARY)' : ''}`,
    `Reason ${cell.reasonCode}`,
    `HTTP ${cell.httpStatus ?? 'none'}`,
    `Final path ${cell.finalPath ?? 'none'}`,
    `Evidence channel ${cell.evidenceChannel}`,
    `Marker visible ${cell.markerVisible} / deny text ${cell.denyTextVisible}`,
    `Canary in page ${cell.canaryInDom} / in network ${cell.canaryInNetwork}`,
    `Recorded at ${cell.timestamp}`,
    `Screenshot ${cell.screenshot === null ? 'none' : cell.screenshot.sha256}`,
  ];
  return lines.join('\n');
}
