import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

describe('Entries header links', () => {
  it('shows Calendar, Scheduled and Subscriptions links before New Entry', async () => {
    renderApp({ path: '/entries', seed: ONBOARDED });
    const header = (await screen.findByRole('heading', { name: 'Entries' })).parentElement;
    if (!header) throw new Error('no header');
    const links = within(header).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Calendar',
      'Scheduled',
      'Subscriptions',
      'New Entry',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/entries/calendar',
      '/entries/scheduled',
      '/entries/subscriptions',
      '/entries/new',
    ]);
  });
});
