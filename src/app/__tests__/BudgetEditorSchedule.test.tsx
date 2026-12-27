import type { CivilDate } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

async function open() {
  const c = controlledStart([...ONBOARDED]);
  renderApp({ path: '/plan/budgets/new', start: c.start });
  await screen.findByRole('dialog', { name: 'New budget' });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

const pill = (name: string) => screen.getByRole('radio', { name });
const first = '2026-12-01' as CivilDate;

describe('Budget editor schedule (stories 20 to 23)', () => {
  it('offers the seven presets, Monthly chosen, starting the first of the month (story 20)', async () => {
    await open();
    for (const name of [
      'Ongoing (no date limit)',
      'Monthly',
      'Weekly',
      'Every 2 weeks',
      'Yearly',
      'One-time dates',
      'Custom repeat',
    ]) {
      expect(pill(name)).toBeVisible();
    }
    expect(pill('Monthly')).toBeChecked();
    expect(screen.getByLabelText('First period starts')).toHaveValue(first);
  });

  it('shows no end date for Ongoing and labels Starts (story 22)', async () => {
    const user = await open();
    await user.click(pill('Ongoing (no date limit)'));
    expect(screen.getByLabelText('Starts')).toBeVisible();
    expect(screen.queryByLabelText('Ends')).toBeNull();
  });

  it('shows Every and the units for Custom repeat, out of range blocks Save (story 21)', async () => {
    const user = await open();
    await user.click(pill('Custom repeat'));
    expect(screen.getByLabelText('Every')).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Weeks' })).toBeVisible();
    await user.clear(screen.getByLabelText('Every'));
    await user.type(screen.getByLabelText('Every'), '5000');
    expect(await screen.findByText('Repeat length is out of range')).toBeVisible();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled();
  });

  it('flags an end date before the start and blocks Save (story 22)', async () => {
    const user = await open();
    await user.type(screen.getByLabelText('Budget name'), 'Trip');
    await user.type(screen.getByLabelText('Amount'), '50');
    await user.click(pill('One-time dates'));
    const end = screen.getByLabelText('Ends');
    await user.clear(end);
    await user.type(end, '2026-11-01');
    expect(await screen.findByText('The end date is before the start date')).toBeVisible();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled();
    await user.clear(end);
    await user.type(end, '2026-12-20');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Save$/ })).toBeEnabled();
    });
  });

  it('requires an end date on One-time dates: no clear button, Save blocked (P2)', async () => {
    const user = await open();
    await user.type(screen.getByLabelText('Budget name'), 'Trip');
    await user.type(screen.getByLabelText('Amount'), '50');
    await user.click(pill('One-time dates'));
    expect(screen.queryByRole('button', { name: 'Clear end date' })).toBeNull();
    expect(screen.getByLabelText('Ends')).toBeRequired();
    await user.clear(screen.getByLabelText('Ends'));
    expect(await screen.findByText('Choose an end date.')).toBeVisible();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled();
    await user.type(screen.getByLabelText('Ends'), '2026-12-20');
    await waitFor(() => {
      expect(screen.queryByText('Choose an end date.')).toBeNull();
      expect(screen.getByRole('button', { name: /^Save$/ })).toBeEnabled();
    });
  });
});
