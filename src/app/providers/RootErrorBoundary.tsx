import { Component, type ReactNode } from 'react';

import { AppErrorPage } from '../pages/AppErrorPage';

interface State {
  failed: boolean;
  error: unknown;
}

/** Catches a failure outside the router, so the app never goes blank. */
export class RootErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false, error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, error };
  }

  override render() {
    return this.state.failed ? <AppErrorPage error={this.state.error} /> : this.props.children;
  }
}
