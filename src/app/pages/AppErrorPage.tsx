import { useRouteError } from 'react-router';

import { ErrorView } from './FailureLayout';

/** A failure outside any page: the whole app. */
export function AppErrorPage({ error }: { error: unknown }) {
  return <ErrorView frame="app" title="Something went wrong." error={error} />;
}

/** The root route's error page. */
export function RouteAppErrorPage() {
  return <AppErrorPage error={useRouteError()} />;
}
