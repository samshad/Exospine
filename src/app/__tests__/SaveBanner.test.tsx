import { startDatabase, type StartupResult } from '@/db';
import { createMemoryClient, createMemoryStorage, fixedOwnership } from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

type MemoryClient = Awaited<ReturnType<typeof createMemoryClient>>;

/** A real in-memory database whose saves fail while `control.failing` is set. */
function flakyStart(
  control: { failing: boolean },
  storage = createMemoryStorage(),
): () => Promise<StartupResult> {
  return () =>
    startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: async (): Promise<MemoryClient> => {
        const real = await createMemoryClient();
        return {
          ...real,
          transaction: (statements) =>
            control.failing ? Promise.reject(new Error('disk full')) : real.transaction(statements),
        };
      },
      requestPersistence: () => Promise.resolve(),
      storage,
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a failing save reaches the user', () => {
  it('shows the banner and a notice, then moves on by itself once a retry succeeds', async () => {
    const control = { failing: false };
    renderApp({ start: flakyStart(control) });

    const getStarted = await screen.findByRole('button', { name: 'Get Started' });
    control.failing = true;
    await userEvent.click(getStarted);

    expect(await screen.findByText('1 change not saved. Retrying…')).toBeInTheDocument();
    expect(await screen.findByText('Could not save your changes. Retrying…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Get Started' })).toBeInTheDocument();

    control.failing = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(await screen.findByRole('heading', { name: /Main Currency/i })).toBeInTheDocument();
    expect(screen.queryByText(/not saved/)).not.toBeInTheDocument();
  });

  it('shows the banner on the Main Currency step too', async () => {
    const control = { failing: false };
    renderApp({ start: flakyStart(control) });
    await userEvent.click(await screen.findByRole('button', { name: 'Get Started' }));
    await screen.findByRole('heading', { name: /Main Currency/i });

    control.failing = true;
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeInTheDocument();
  });
});

describe('a normal save', () => {
  it('never shows the not-saved line', async () => {
    renderApp({ start: flakyStart({ failing: false }) });
    const getStarted = await screen.findByRole('button', { name: 'Get Started' });
    const seen: boolean[] = [];
    const watcher = new MutationObserver(() => seen.push(screen.queryByText(/not saved/) !== null));
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true });

    await userEvent.click(getStarted);
    await screen.findByRole('heading', { name: /Main Currency/i });
    watcher.disconnect();

    expect(seen).not.toContain(true);
  });

  it('keeps the line through later retries until everything is saved', async () => {
    const control = { failing: false };
    renderApp({ start: flakyStart(control) });
    const getStarted = await screen.findByRole('button', { name: 'Get Started' });
    control.failing = true;
    await userEvent.click(getStarted);
    await screen.findByText('1 change not saved. Retrying…');

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(screen.getByText('1 change not saved. Retrying…')).toBeInTheDocument();
  });
});

describe('leave warning', () => {
  it('asks the browser to confirm only while something is unsaved', async () => {
    const control = { failing: false };
    renderApp({ start: flakyStart(control) });
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    await screen.findByRole('button', { name: 'Get Started' });
    expect(leave()).toBe(false);

    control.failing = true;
    await userEvent.click(screen.getByRole('button', { name: 'Get Started' }));
    await screen.findByText('1 change not saved. Retrying…');
    expect(leave()).toBe(true);

    control.failing = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    await screen.findByRole('heading', { name: /Main Currency/i });
    expect(leave()).toBe(false);
  });
});

describe('changes lost from the last session', () => {
  it('says how many, and Dismiss removes the notice for good', async () => {
    const storage = createMemoryStorage({ 'exospine.unsavedCount': '2' });
    const first = renderApp({ start: flakyStart({ failing: false }, storage) });

    expect(
      await screen.findByText('2 changes from last time could not be saved'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/from last time/)).not.toBeInTheDocument();
    first.unmount();

    renderApp({ start: flakyStart({ failing: false }, storage) });
    await screen.findByRole('button', { name: 'Get Started' });
    expect(screen.queryByText(/from last time/)).not.toBeInTheDocument();
  });

  it('also shows on the app pages', async () => {
    const storage = createMemoryStorage({ 'exospine.unsavedCount': '1' });
    renderApp({ start: memoryStart(ONBOARDED, storage) });
    expect(
      await screen.findByText('1 change from last time could not be saved'),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Workspaces' })).toBeInTheDocument();
  });

  it('also shows on the onboarding review page', async () => {
    const storage = createMemoryStorage({ 'exospine.unsavedCount': '1' });
    renderApp({ path: '/onboarding', start: memoryStart(ONBOARDED, storage) });
    expect(
      await screen.findByText('1 change from last time could not be saved'),
    ).toBeInTheDocument();
  });
});
