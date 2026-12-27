import { useRouteError } from 'react-router';

import { ErrorView } from './FailureLayout';

/** A failing page, inside the app frame: the top bar and banners stay. */
export function PageErrorPage() {
  return (
    <ErrorView frame="page" title="Something went wrong on this page." error={useRouteError()} />
  );
}
