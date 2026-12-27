import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const NOTE =
  'Money back from a shop or a friend. You pay 80.00 for dinner and a friend gives you 40.00 back: 40.00 is spent in the end.';

async function openNewEntry() {
  renderApp({ path: '/entries/new', seed: ONBOARDED });
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  const refund = () => within(dialog).getByRole('switch', { name: 'This is a refund' });
  return { user, dialog, refund };
}

describe('the note under "This is a refund" (#692)', () => {
  it('shows on an expense only while the switch is on, and describes the switch', async () => {
    const { user, dialog, refund } = await openNewEntry();
    expect(within(dialog).queryByText(NOTE)).not.toBeInTheDocument();
    expect(refund()).not.toHaveAttribute('aria-describedby');

    await user.click(refund());
    expect(within(dialog).getByText(NOTE)).toBeVisible();
    expect(refund()).toHaveAccessibleDescription(NOTE);

    await user.click(refund());
    expect(within(dialog).queryByText(NOTE)).not.toBeInTheDocument();
    expect(refund()).not.toHaveAttribute('aria-describedby');
  });

  it('is not shown on income with the switch on', async () => {
    const { user, dialog, refund } = await openNewEntry();
    await user.click(within(dialog).getByRole('tab', { name: 'Income' }));
    await user.click(refund());
    expect(refund()).toBeChecked();
    expect(within(dialog).queryByText(NOTE)).not.toBeInTheDocument();
    expect(refund()).not.toHaveAttribute('aria-describedby');
  });
});
