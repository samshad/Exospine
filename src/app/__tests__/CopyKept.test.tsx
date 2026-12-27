import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from './helpers/bin-app';
import { openCopyApp } from './helpers/copy-app';
import { KEPT_LINE } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const ONE_SET = ['One', 'Two'];

/** Two Entries of a Closed Account selected, and "Copy to account…" open with Savings picked. */
async function openCopy() {
  const app = await openCopyApp();
  await app.select(...ONE_SET);
  await app.pickSavings();
  return { ...app, button: app.button() };
}

describe('Copy to account that storage refuses', () => {
  it('pressed once stores one set when storage recovers', async () => {
    const app = await openCopy();
    app.refuse();
    await app.press();
    expect(await app.dialog().findByText(KEPT_LINE)).toBeVisible();
    expect(await app.copies()).toEqual([]);
    await app.mend();
    expect(await app.copies()).toEqual(ONE_SET);
  });
});

describe('Copy to account on slow storage', () => {
  it.each([
    ['once', 1],
    ['again while it is on its way', 2],
  ])('pressed %s stores one set', async (_, presses) => {
    const app = await openCopy();
    const land = app.hold();
    await app.press();
    expect(app.button).toBeDisabled();
    if (presses === 2) await app.press();
    expect(await app.copies()).toEqual([]);
    land();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await app.settle();
    expect(await app.copies()).toEqual(ONE_SET);
  });
});

describe('Copy to account that is saved, with its answer lost', () => {
  it('pressed once stores one set, also after it is tried again', async () => {
    const app = await openCopy();
    app.loseAnswer();
    await app.press();
    expect(await app.copies()).toEqual(ONE_SET);
    await app.retry();
    expect(await app.copies()).toEqual(ONE_SET);
  });
});
