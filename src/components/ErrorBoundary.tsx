import { Component, type ErrorInfo, type ReactNode } from 'react';
import { recordError } from '../lib/errorLog';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** A page inside the app: the rest stays usable. Changing the key clears the error. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
  resetKey?: string;
}

/** Shows a way out instead of an empty screen when a page breaks. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    recordError(error, info.componentStack ?? undefined);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="paper-card mx-auto mt-10 max-w-md space-y-3 rounded-2xl p-6 text-center">
        <h1 className="font-serif text-xl font-semibold text-ink">Bir şeyler ters gitti</h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          Kelimelerin ve ilerlemen cihazında duruyor. Sayfayı yeniden açmak çoğu zaman yeter.
        </p>
        <p className="break-words rounded-xl bg-surface-elevated px-3 py-2 font-mono text-xs text-ink-muted">
          {this.state.error.message}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="min-h-11 rounded-xl border border-border bg-surface-elevated px-3 text-sm font-semibold text-ink"
          >
            Yeniden dene
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 rounded-xl bg-ink px-3 text-sm font-semibold text-surface"
          >
            Uygulamayı yenile
          </button>
        </div>
      </div>
    );
  }
}
