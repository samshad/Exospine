/** What the Category choice knows when a read of the use of Categories fails (#967, R13, R22). */
import { waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  BOOKS_READ,
  breakRead,
  COUNT_READ,
  holdRead,
  mount,
  openStored,
  pause,
  seen,
  storedBooks,
  studio,
  used,
  WAIT,
} from './category-help-setup';

vi.setConfig({ testTimeout: 60_000 });

const stored = [used('one', 'cat-groceries', '2026-12-01')];
const COUNTED = { recent: { 'cat-groceries': 1 }, everUsed: ['cat-groceries'] };
const UNKNOWN = { recent: {}, everUsed: null };

type App = ReturnType<typeof mount>;

/** Waits until the failing read was asked for and React Query has given up on it. */
async function gaveUp(app: App, failed: () => number) {
  await waitFor(() => {
    expect(failed()).toBeGreaterThan(0);
    expect(app.queryClient.isFetching()).toBe(0);
  }, WAIT);
  await pause();
}

describe('a read that has never answered', () => {
  it.each([
    ['with a business Book', storedBooks(studio), true],
    ['with Home alone', [], false],
  ])('the count fails %s: nothing known of use, the Books as read (R22)', async (_n, rest, has) => {
    const database = await openStored(stored, rest);
    const count = breakRead(database, COUNT_READ);
    const app = mount(database);
    await app.settled();

    expect(count.failed()).toBeGreaterThan(0);
    expect(seen(app.read())).toEqual({ ready: true, ...UNKNOWN, hasBusinessBook: has });
  });

  it('the Books fail: the use as read, and nothing is hidden (R22)', async () => {
    const database = await openStored(stored);
    const books = breakRead(database, BOOKS_READ);
    const app = mount(database);
    await app.settled();

    expect(books.failed()).toBeGreaterThan(0);
    expect(seen(app.read())).toEqual({ ready: true, ...COUNTED, hasBusinessBook: true });
  });

  it('both fail: the order of the list, and nothing is hidden (R22)', async () => {
    const database = await openStored(stored);
    const count = breakRead(database, COUNT_READ);
    const books = breakRead(database, BOOKS_READ);
    const app = mount(database);
    await app.settled();

    expect(count.failed()).toBeGreaterThan(0);
    expect(books.failed()).toBeGreaterThan(0);
    expect(seen(app.read())).toEqual({ ready: true, ...UNKNOWN, hasBusinessBook: true });
  });
});

describe('a later read that fails after a good one', () => {
  it('the Books, last read with Home alone: still no business Book (R22)', async () => {
    const app = mount(await openStored(stored));
    await app.settled();
    const good = { ready: true, ...COUNTED, hasBusinessBook: false };
    expect(seen(app.read())).toEqual(good);
    const books = breakRead(app.database, BOOKS_READ);

    await app.addBook();
    await gaveUp(app, books.failed);

    expect(seen(app.read())).toEqual(good);
  });

  it('the Books, last read with a business Book: still one (R22)', async () => {
    const app = mount(await openStored(stored, storedBooks({ ...studio, id: 'first' as never })));
    await app.settled();
    const books = breakRead(app.database, BOOKS_READ);

    await app.addBook();
    await gaveUp(app, books.failed);

    expect(seen(app.read())).toEqual({ ready: true, ...COUNTED, hasBusinessBook: true });
  });

  it('the count: the last good one stays, the Books as read (R13, R22)', async () => {
    const app = mount(await openStored(stored));
    await app.settled();
    const count = breakRead(app.database, COUNT_READ);

    await app.saveEntry(used('two', 'cat-health', '2027-01-02'));
    await app.addBook();
    await gaveUp(app, count.failed);

    await waitFor(() => {
      expect(seen(app.read())).toEqual({ ready: true, ...COUNTED, hasBusinessBook: true });
    }, WAIT);
  });

  it('both: what was read last stays (R13, R22)', async () => {
    const app = mount(await openStored(stored));
    await app.settled();
    const count = breakRead(app.database, COUNT_READ);
    const books = breakRead(app.database, BOOKS_READ);

    await app.saveEntry(used('two', 'cat-health', '2027-01-02'));
    await app.addBook();
    await gaveUp(app, () => Math.min(count.failed(), books.failed()));

    expect(seen(app.read())).toEqual({ ready: true, ...COUNTED, hasBusinessBook: false });
  });
});

describe('ready', () => {
  it.each([
    ['the count', COUNT_READ, BOOKS_READ],
    ['the Books', BOOKS_READ, COUNT_READ],
  ])('is false while %s alone is still being read', async (_n, held, other) => {
    const database = await openStored(stored, storedBooks(studio));
    const slow = holdRead(database, held);
    const fast = holdRead(database, other);
    const app = mount(database);
    await waitFor(() => {
      expect(slow.asked()).toBeGreaterThan(0);
      expect(fast.asked()).toBeGreaterThan(0);
    }, WAIT);
    await pause();
    expect(app.read().ready).toBe(false);

    fast.release();
    await waitFor(() => {
      expect(app.queryClient.isFetching()).toBe(1);
    }, WAIT);
    await pause();
    expect(app.read().ready).toBe(false);

    slow.release();
    await app.settled();
    expect(seen(app.read())).toEqual({ ready: true, ...COUNTED, hasBusinessBook: true });
  });

  it.each([
    ['the count has failed and the Books are', COUNT_READ, BOOKS_READ],
    ['the Books have failed and the count is', BOOKS_READ, COUNT_READ],
  ])('is false while %s still being read', async (_n, broken, held) => {
    const database = await openStored(stored);
    const slow = holdRead(database, held);
    const failing = breakRead(database, broken);
    const app = mount(database);
    await waitFor(() => {
      expect(slow.asked()).toBeGreaterThan(0);
      expect(failing.failed()).toBeGreaterThan(0);
      expect(app.queryClient.isFetching()).toBe(1);
    }, WAIT);
    await pause();
    expect(app.read().ready).toBe(false);

    slow.release();
    await app.settled();
  });

  it('stays true while both are read again after good reads', async () => {
    const app = mount(await openStored(stored));
    await app.settled();
    const count = holdRead(app.database, COUNT_READ);
    const books = holdRead(app.database, BOOKS_READ);

    // Not awaited: it ends only when the held reads have answered.
    void app.queryClient.invalidateQueries();
    await waitFor(() => {
      expect(count.asked()).toBeGreaterThan(0);
      expect(books.asked()).toBeGreaterThan(0);
    }, WAIT);
    await pause();

    expect(seen(app.read())).toEqual({ ready: true, ...COUNTED, hasBusinessBook: false });
    count.release();
    books.release();
    await app.settled();
  });

  it.each([
    ['the count', COUNT_READ],
    ['the Books', BOOKS_READ],
  ])('stays true while %s, which failed at first, is read again', async (_n, match) => {
    const database = await openStored(stored);
    const broken = breakRead(database, match);
    const app = mount(database);
    await app.settled();
    broken.restore();
    const again = holdRead(database, match);

    void app.queryClient.invalidateQueries();
    await waitFor(() => {
      expect(again.asked()).toBeGreaterThan(0);
    }, WAIT);
    await pause();

    expect(app.read().ready).toBe(true);
    again.release();
    await app.settled();
  });
});
