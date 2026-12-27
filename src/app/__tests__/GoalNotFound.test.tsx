import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

describe('Goal page that is gone (story 30)', () => {
  it('says the goal no longer exists and links back to Plan', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/plan/goals/nope', seed: [...ONBOARDED] });
    expect(await screen.findByText('This goal no longer exists.')).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Back to Plan' }));
    expect(await screen.findByRole('heading', { name: 'Plan' })).toBeVisible();
  });

  it('says the same for an address that is not a goal id', async () => {
    renderApp({ path: '/plan/goals/not%20an%20id', seed: [...ONBOARDED] });
    expect(await screen.findByText('This goal no longer exists.')).toBeVisible();
  });
});
