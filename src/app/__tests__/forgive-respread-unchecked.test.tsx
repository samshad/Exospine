/** What Forgive and Respread say when the check after the save keeps failing, at the press and late. */
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOTH, GONE, LEFT_CHANGED, openLoan, type Which } from './helpers/forgive-respread-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
  });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const UNCHECKED = "Couldn't check if this was saved. Look at this loan before you do it again.";
/** Said after `UNCHECKED`, once the check finds that it was not written. */
const NOT_SAVED: Readonly<Record<Which, string>> = {
  'Forgive remaining':
    'An earlier try to forgive this loan was not saved. Look at the loan before you do it again.',
  Respread:
    'An earlier try to respread this loan was not saved. Look at the loan before you do it again.',
};
const ANY_NOT_SAVED = /^An earlier try/;
/** Anything else either button says of a Forgive or a Respread. */
const OTHER_WORDS = /^(Nothing was|Installments|The installments are|Forgave|Couldn't record)/;

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The three tries of a check: at once, after 0.5 s and after 1 s more. */
const threeTries = () => wait(1500);
/** The next try of a check that failed three times. */
const nextTry = () => wait(30_000);

type App = Awaited<ReturnType<typeof openLoan>>;

const forgiven = async (app: App) =>
  (await app.query("SELECT id FROM entries WHERE kind = 'loan-forgiveness'")).length;
const waiting = async (app: App) =>
  (
    await app.query<{ amount: number }>(
      "SELECT amount FROM entries WHERE loan_id = 'l1' AND status = 'scheduled' ORDER BY amount",
    )
  ).map(({ amount }) => amount);
const UNEVEN = [20000, 25000, 25000, 25000];

async function expectWrittenOnce(app: App, which: Which, each = 25000) {
  expect(await forgiven(app)).toBe(which === 'Forgive remaining' ? 1 : 0);
  expect(await waiting(app)).toEqual(which === 'Forgive remaining' ? [] : [each, each, each, each]);
}

/** Kept, then the Loan changes, so that the write is held back and its check fails three times. */
async function uncheckedLate(which: Which) {
  const app = await openLoan(which);
  app.refuse();
  await app.press();
  await app.meanwhile([...LEFT_CHANGED]);
  app.failNext(3);
  await app.mend();
  await threeTries();
  expect(await screen.findAllByText(UNCHECKED)).toHaveLength(1);
  expect(screen.queryByText(ANY_NOT_SAVED)).toBeNull();
  return app;
}

/** The person looks at the Loan; for a Forgive its dialog is open again. */
async function openAgain(app: App, which: Which) {
  if (which === 'Respread') return;
  await app.user.click(await screen.findByRole('button', { name: which }));
  await within(await screen.findByRole('dialog', { name: which })).findByText(/900\.00/);
}

const expectNotSavedOnce = async (which: Which) => {
  expect((await screen.findAllByText(ANY_NOT_SAVED)).map((said) => said.textContent)).toEqual([
    NOT_SAVED[which],
  ]);
};

describe.each(BOTH)('%s', (which) => {
  it('says at the press that it could not be checked, with no dialog open', async () => {
    const app = await openLoan(which);
    app.failNext(3);
    await app.press();
    await threeTries();
    expect(await screen.findAllByText(UNCHECKED)).toHaveLength(1);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Forgive remaining' })).toBeNull();
    });
    expect(screen.queryByText(OTHER_WORDS)).toBeNull();
    await expectWrittenOnce(app, which);
  });

  it('says so once when late, and once more when it is found not written', async () => {
    const app = await uncheckedLate(which);
    await nextTry();
    await expectNotSavedOnce(which);
    expect(screen.queryByText(OTHER_WORDS)).toBeNull();
    expect(screen.queryAllByText(UNCHECKED).length).toBeLessThanOrEqual(1);
    expect(app.unsavedAtNextStart()).toBe('0');
    expect(await forgiven(app)).toBe(0);
    expect(await waiting(app)).toEqual(UNEVEN);
    await nextTry();
    expect(screen.queryByText(ANY_NOT_SAVED)).toBeNull();
    expect(screen.queryByText(OTHER_WORDS)).toBeNull();
  });

  it('says that it was not saved also when the page was left', async () => {
    const app = await uncheckedLate(which);
    await app.go('/accounts');
    await nextTry();
    await expectNotSavedOnce(which);
    expect(screen.queryByText(OTHER_WORDS)).toBeNull();
  });

  it('done again and saved, still says that the earlier one was not', async () => {
    const app = await uncheckedLate(which);
    await openAgain(app, which);
    await app.press();
    await expectWrittenOnce(app, which, 22500);
    expect(screen.queryByText(ANY_NOT_SAVED)).toBeNull();
    await nextTry();
    await expectNotSavedOnce(which);
    expect(screen.queryByText(/^Couldn't record/)).toBeNull();
    await expectWrittenOnce(app, which, 22500);
  });

  it('is told at the next start when the tab closes before the check answers', async () => {
    const app = await uncheckedLate(which);
    await app.finish();
    await app.settle();
    expect(app.unsavedAtNextStart()).toBe('1');
    expect(screen.queryByText(OTHER_WORDS)).toBeNull();
    // This tab may say it too: it reloads 1 s after the handover.
    expect(screen.queryAllByText(ANY_NOT_SAVED).length).toBeLessThanOrEqual(1);
  });

  it('pressed again and refused, says that, then that the first was not saved', async () => {
    const app = await uncheckedLate(which);
    await openAgain(app, which);
    await app.meanwhile([...GONE]);
    await app.press();
    expect((await screen.findAllByText(OTHER_WORDS)).map((said) => said.textContent)).toEqual([
      which === 'Forgive remaining'
        ? 'Nothing was forgiven. This loan was deleted.'
        : 'Installments not respread. This loan was deleted.',
    ]);
    await nextTry();
    await expectNotSavedOnce(which);
    expect(screen.queryByText(/^Couldn't record/)).toBeNull();
    expect(screen.queryAllByText(OTHER_WORDS).length).toBeLessThanOrEqual(1);
  });

  it('saved with its answer lost, then not checked, says so and is not written again', async () => {
    const app = await openLoan(which);
    app.loseAnswer();
    await app.press();
    app.failNext(3);
    await app.retry();
    await threeTries();
    expect(await screen.findAllByText(UNCHECKED)).toHaveLength(1);
    await nextTry();
    expect(screen.queryByText(OTHER_WORDS)).toBeNull();
    expect(screen.queryByText(ANY_NOT_SAVED)).toBeNull();
    expect(app.unsaved()).toBe(0);
    await expectWrittenOnce(app, which);
  });
});
