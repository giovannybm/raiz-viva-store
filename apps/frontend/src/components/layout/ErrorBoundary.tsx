import { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureFrontendError } from '@/lib/observability';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    captureFrontendError(error, {
      componentStack: (info.componentStack ?? '').slice(0, 500),
    });
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen flex items-center justify-center bg-background px-6 py-12 text-foreground">
          <section className="max-w-md w-full rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
            <h1 className="font-serif text-2xl text-foreground">
              Ocurrió un error inesperado
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Tu carrito y datos guardados siguen seguros. Recarga la página para continuar.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
            >
              Recargar página
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
