import { ONBOARDED, renderApp } from './helpers/render-app';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

describe('Budget detail that is gone (story 60)', () => {
  it('says the Budget no longer exists and links back to Plan', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/plan/budgets/missing', seed: [...ONBOARDED] });
    expect(await screen.findByText('This budget no longer exists.')).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Back to Plan' }));
    expect(await screen.findByRole('heading', { name: 'Plan' })).toBeVisible();
  });
});
