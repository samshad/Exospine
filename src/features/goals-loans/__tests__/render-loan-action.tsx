import type { Statement } from '@/db';
import { wrapperFor } from '@/db/testing';
import { openBinDatabase } from '@/db/testing/bin-fixture';
import { Toaster } from '@/components/ui/sonner';
import { render } from '@testing-library/react';
import { type ReactNode } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';

/**
 * Renders a Loan action host (router, Query client, toasts) over a database that holds the first-run
 * seed and `seed`. `query` reads it, `write` changes it behind the app's back.
 */
export async function renderLoanAction(host: ReactNode, seed: readonly Statement[]) {
  const database = await openBinDatabase();
  const seeded = await database.tracker.write('loan:seed', [...seed]);
  if (!seeded.saved) throw new Error('test seed was not saved');
  const Wrapper = wrapperFor(database);
  const router = createMemoryRouter([{ path: '/', element: host }]);
  render(
    <Wrapper>
      <RouterProvider router={router} />
      <Toaster />
    </Wrapper>,
  );
  return {
    query: <Row extends Record<string, string | number | null>>(sql: string) =>
      database.client.query<Row>(sql),
    write: (statements: readonly Statement[]) =>
      database.tracker.write('loan:test', [...statements]),
  };
}
