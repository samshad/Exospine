import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CALENDAR_PATH, scheduledPath, SUBSCRIPTIONS_PATH } from '@/shared/lib/new-entry-address';

import { ONBOARDED, renderApp } from './helpers/render-app';

const PAGES = [
  { path: CALENDAR_PATH, heading: 'Calendar' },
  { path: scheduledPath(), heading: 'Scheduled' },
  { path: SUBSCRIPTIONS_PATH, heading: 'Subscriptions' },
];

describe('Scheduled routes', () => {
  it.each(PAGES)('opens $heading at $path, not the Edit entry editor', async (page) => {
    renderApp({ path: page.path, seed: ONBOARDED });
    expect(await screen.findByRole('heading', { level: 1, name: page.heading })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Edit entry' })).toBeNull();
  });

  it.each(PAGES)('the Entries header link reaches $heading', async (page) => {
    renderApp({ path: '/entries', seed: ONBOARDED });
    await userEvent.click(await screen.findByRole('link', { name: page.heading }));
    expect(await screen.findByRole('heading', { level: 1, name: page.heading })).toBeVisible();
  });
});
