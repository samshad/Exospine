import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const FAILED_TEXT = 'Could not merge accounts';

const account = (id: string, name: string): Statement =>
  accountStatement(testAccount({ id: id as AccountId, name }));

const SEED: readonly Statement[] = [...ONBOARDED, account('travel', 'Travel')];

/** Every write fails, so the merge keeps retrying. */
const breakMarkers: Statement = {
  sql: 'ALTER TABLE delete_markers RENAME TO gone',
  params: [],
};

async function confirmMerge(start: () => ReturnType<ReturnType<typeof controlledStart>['start']>) {
  renderApp({ path: '/accounts/travel', start });
  const user = userEvent.setup();
  await screen.findByRole('heading', { name: 'Travel', level: 1 });
  await user.click(await screen.findByRole('button', { name: 'Merge into…' }));
  const picker = await screen.findByRole('dialog', { name: 'Merge "Travel" into' });
  await user.click(within(picker).getByRole('button', { name: /Cash/ }));
  const confirm = await screen.findByRole('dialog', { name: 'Merge into "Cash"?' });
  await waitFor(() => {
    expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
  });
  return { user, confirm };
}

describe('Account merge while the save is not finished', () => {
  it('shows no failure text while an Account merge is retrying, and the banner counts it', async () => {
    const { user, confirm } = await confirmMerge(controlledStart([...SEED, breakMarkers]).start);
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText(FAILED_TEXT)).toBeNull();
  });

  it('shows the failure text when an Account merge is refused', async () => {
    const c = controlledStart(SEED);
    const { user, confirm } = await confirmMerge(c.start);
    c.stop();
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText(FAILED_TEXT)).toBeVisible();
  });
});
