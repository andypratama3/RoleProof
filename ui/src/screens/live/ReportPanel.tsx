import { useState } from 'react';
import { errorMessage, requestJson } from '../../lib/api';

interface ReportFile {
  name: string;
  url: string;
}

interface ReportResponse {
  runId: string;
  dir: string;
  files: ReportFile[];
}

const LABEL: Record<string, string> = {
  'report-id.docx': 'DOCX (ID)',
  'report-en.docx': 'DOCX (EN)',
  'report-id.html': 'HTML (ID)',
  'report-en.html': 'HTML (EN)',
  'fix-prompt.md': 'Fix prompt',
};

type State =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'ready'; files: ReportFile[] }
  | { kind: 'failed'; message: string };

/**
 * Builds the DOCX/HTML/fix-prompt reports for the run on screen through POST /api/runs/:id/report
 * (the same writer as `roleproof report`) and links them for download.
 */
export function ReportPanel({ runId, disabled }: { runId: string; disabled: boolean }) {
  const [state, setState] = useState<State>({ kind: 'idle' });

  const build = async () => {
    setState({ kind: 'working' });
    try {
      const result = await requestJson<ReportResponse>(
        `/api/runs/${encodeURIComponent(runId)}/report`,
        'POST',
      );
      setState({ kind: 'ready', files: result.files });
    } catch (error) {
      setState({ kind: 'failed', message: errorMessage(error) });
    }
  };

  return (
    <section aria-labelledby="report-title" className="rounded-lg border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="report-title" className="font-semibold">
          Report
        </h2>
        <p className="text-sm text-muted">
          DOCX in Indonesian and English, standalone HTML and fix-prompt.md, written into the run
          folder.
        </p>
        <button
          type="button"
          onClick={build}
          disabled={disabled || state.kind === 'working'}
          className="rounded-md border border-ink bg-ink px-3 py-1.5 text-sm font-semibold text-canvas hover:bg-muted disabled:opacity-50 sm:ml-auto"
        >
          {state.kind === 'working'
            ? 'Building…'
            : state.kind === 'ready'
              ? 'Rebuild report'
              : 'Build report'}
        </button>
      </div>

      {disabled && <p className="mt-2 text-sm text-muted">Available once the run has finished.</p>}

      {state.kind === 'failed' && (
        <p role="alert" className="mt-3 rounded-md border-2 border-leak px-3 py-2 text-sm">
          <strong>The report was not built:</strong> {state.message}
        </p>
      )}

      {state.kind === 'ready' && (
        <ul aria-label="Report files" className="mt-3 flex flex-wrap gap-2">
          {state.files.map((file) => (
            <li key={file.name}>
              <a
                href={file.url}
                download={file.name}
                className="inline-block rounded-md border border-edge px-3 py-1.5 text-sm font-medium hover:bg-raised"
              >
                {LABEL[file.name] ?? file.name}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
