import { FAKE_REFRESH_ANSWER } from '@/db/testing/fake-login-port';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DATA_BACKUP, pages, signOut } from './helpers/sign-out-app';
import { NOTE_KEY, SIGN_OUT_MARK } from './helpers/sign-in-app';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** A Device whose first refresh gets no answer. */
async function silentServer() {
  const device = pages();
  device.login.answerRefresh({
    status: 200,
    body: { ...FAKE_REFRESH_ANSWER, email: 'late@example.com' },
  });
  const release = device.login.hold('refresh');
  device.open(DATA_BACKUP);
  await screen.findByText('Checking your sign-in…');
  await waitFor(() => {
    expect(device.login.count('refresh')).toBe(1);
  });
  return { ...device, release };
}

describe('a server that never answers', () => {
  it('counts as offline after 15 seconds and not before, and its late answer is ignored', async () => {
    const { storage, release } = await silentServer();
    const note = storage.get(NOTE_KEY);

    await wait(14_000);
    expect(screen.getByText('Checking your sign-in…')).toBeInTheDocument();
    await wait(1_000);
    expect(await screen.findByText('Signed in, but offline')).toBeInTheDocument();

    release();
    await wait(1_000);
    expect(screen.getByText('Signed in, but offline')).toBeInTheDocument();
    expect(screen.queryByText('late@example.com', { exact: false })).not.toBeInTheDocument();
    expect(storage.get(NOTE_KEY)).toBe(note);
  });

  it('lets a waiting sign-out go on after 15 seconds', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { login, storage } = await silentServer();

    await signOut(user);
    expect(await screen.findByText('Local only')).toBeInTheDocument();
    await wait(5_000);
    expect(login.count('signOut')).toBe(0);
    await wait(11_000);

    expect(login.count('signOut')).toBe(1);
    expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    expect(screen.getByText('Local only')).toBeInTheDocument();
  });
});
