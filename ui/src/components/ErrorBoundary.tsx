import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RoleProof UI crashed', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <div className="w-full max-w-2xl rounded-lg border border-line bg-panel p-6">
          <h1 className="text-xl font-semibold">The RoleProof UI stopped</h1>
          <p className="mt-2 text-muted">
            An unexpected error broke this page. Only this browser page is affected, not the
            roleproof command. Reload the page to continue.
          </p>
          <pre className="mt-4 max-h-64 overflow-auto rounded border border-line bg-canvas p-3 font-mono text-sm whitespace-pre-wrap text-leak">
            {error.message}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-md border border-ink bg-ink px-4 py-2 font-semibold text-canvas hover:bg-muted"
          >
            Reload page
          </button>
        </div>
      </main>
    );
  }
}
