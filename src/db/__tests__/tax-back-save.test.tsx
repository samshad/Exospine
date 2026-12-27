/**
 * "Money writes" for a tax payment through `useSaveEntry` (#706). There is no check after this
 * write (it asks nothing of other rows), so "the check fails" cannot happen.
 */
import type { Entry, MinorUnits } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDeleteEntry } from '../hooks/use-delete-writes';
import { useSaveEntry } from '../hooks/use-entries';
import { useUnmarkTaxFiling } from '../tax';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { LOST_KEY, readCount } from '../save/save-tracker';
import { createTabOwnership } from '../tabs/tab-ownership';
import { createFakeBrowser } from '../testing/fake-tabs';
import { wrapperFor } from '../testing/query-wrapper';
import { FILING, openTax, paid, pay, payment, stored } from './tax-back-setup';

async function open(ownership?: Parameters<typeof openTax>[0]) {
  const app = await openTax(ownership);
  const { result } = renderHook(
    () => ({ save: useSaveEntry(), remove: useDeleteEntry(), unmark: useUnmarkTaxFiling() }),
    { wrapper: wrapperFor(app.database) },
  );
  /** One press of Save: what the window says, `saved` or the error's words. */
  const press = (entry: Entry = payment(), isNew = true) =>
    act(() =>
      result.current.save
        .mutateAsync(
          isNew
            ? { entry, isNew, next: [], learned: null }
            : { entry, isNew, next: [], learned: null, fields: ['amount'] },
        )
        .then(
          () => 'saved',
          (error: unknown) => (error instanceof Error ? error.message : 'failed'),
        ),
    );
  const flush = () => act(() => app.database.tracker.flush());
  const count = async () =>
    (await app.database.client.query<{ n: number }>('SELECT COUNT(*) AS n FROM entries'))[0]?.n;
  return { ...app, result, press, flush, count };
}

const OTHER_AMOUNT = payment({ amount: 500 as MinorUnits });

describe('saving a tax payment', () => {
  it('is checked first, new or edited: a wrong one is refused and nothing is written', async () => {
    const app = await open();
    const wrong = payment({ amount: 0 as MinorUnits });
    expect(await app.press(wrong)).toContain('amount-not-positive');
    expect(await app.count()).toBe(0);
    await pay(app.database);
    expect(await app.press(wrong, false)).toContain('amount-not-positive');
    expect(await stored(app.database)).toEqual(payment());
  });

  it('storage refuses, then recovers: it waits, then one row', async () => {
    const app = await open();
    app.refuse();
    expect(await app.press()).toContain('Not saved yet');
    expect(await app.count()).toBe(0);
    app.recover();
    await app.flush();
    expect(await app.count()).toBe(1);
    expect(await stored(app.database)).toEqual(payment());
  });

  it('the answer is lost: the retry adds no second row', async () => {
    const app = await open();
    app.loseAnswer();
    expect(await app.press()).toContain('Not saved yet');
    await app.flush();
    expect(await app.count()).toBe(1);
    expect(await paid(app.database)).toEqual([{ currency: 'CAD', paid: 12000 }]);
  });

  it('the filing is unmarked before the retry: the payment is saved all the same', async () => {
    const app = await open();
    app.refuse();
    await app.press();
    app.recover();
    await act(() => app.result.current.unmark.mutateAsync({ taxFilingId: FILING }));
    await app.flush();
    expect(await stored(app.database)).toEqual(payment());
  });

  it('the row is deleted before the retry of a lost answer: it stays deleted', async () => {
    const app = await open();
    app.loseAnswer();
    await app.press();
    await act(() =>
      app.result.current.remove.mutateAsync({ entry: payment(), categoryName: null }),
    );
    await app.flush();
    expect(await app.count()).toBe(0);
    expect(await listAllBinItems(app.database.client)).toHaveLength(1);
  });

  it('a waiting edit does not bring back a payment deleted meanwhile', async () => {
    const app = await open();
    await pay(app.database);
    app.refuse();
    await app.press(OTHER_AMOUNT, false);
    app.recover();
    await act(() =>
      app.result.current.remove.mutateAsync({ entry: payment(), categoryName: null }),
    );
    await app.flush();
    expect(await app.count()).toBe(0);
  });

  it('pressed again in the open window while it waits: one row, the newest amount', async () => {
    const app = await open();
    app.refuse();
    await app.press();
    await app.press(OTHER_AMOUNT);
    app.recover();
    await app.flush();
    expect(await app.count()).toBe(1);
    expect(await stored(app.database)).toEqual(OTHER_AMOUNT);
  });

  // As every new Entry (`insertEntryOnceStatement`): the id is taken, so nothing is added.
  it('pressed again in the open window after a lost answer: the first row stays', async () => {
    const app = await open();
    app.loseAnswer();
    await app.press();
    expect(await app.press(OTHER_AMOUNT)).toBe('saved');
    expect(await app.count()).toBe(1);
    expect(await stored(app.database)).toEqual(payment());
  });

  it('opened again, a new window is a new payment, and "Paid" adds both up', async () => {
    const app = await open();
    app.loseAnswer();
    await app.press();
    await app.press(payment({ id: 'second' as Entry['id'] }));
    await app.flush();
    expect(await app.count()).toBe(2);
    expect(await paid(app.database)).toEqual([{ currency: 'CAD', paid: 24000 }]);
  });

  it('"Use here" in another tab while storage refuses: never written, and told as lost', async () => {
    const browser = createFakeBrowser();
    const tab = () =>
      createTabOwnership({
        locks: browser.lockPort(),
        channel: browser.channelPort(),
        reload: () => undefined,
      });
    const app = await open(tab());
    app.refuse();
    await app.press();
    const other = tab();
    expect(await other.start()).toBe('parked');
    await act(() => other.useHere());
    app.recover();
    await app.flush();
    expect(await app.count()).toBe(0);
    expect(readCount(app.counts, LOST_KEY) + readCount(app.counts, 'exospine.unsavedCount')).toBe(
      1,
    );
    expect(await app.press()).not.toBe('saved');
    expect(await app.count()).toBe(0);
  });
});
