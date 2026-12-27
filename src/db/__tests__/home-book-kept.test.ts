import { describe, expect, it } from 'vitest';

import { type BookId, newBusinessBook, pickableBooks, utcMillis, validateBook } from '@/domain';

import { createBookStatement, listBooks } from '../repositories/books-repository';
import { saveKeys } from '../save/save-keys';
import {
  bookRows,
  clearedDevice,
  filledDevice,
  HOME_ROW,
  open,
  restoreWithBooks,
} from './home-book-setup';

const STUDIO = 'studio' as BookId;

describe('Home is always there (#689)', () => {
  it('a clear leaves exactly one Book, Home', async () => {
    const { client } = await clearedDevice();
    expect(await bookRows(client)).toEqual([HOME_ROW]);
  });

  it('a Restore of a Backup without Home leaves Home there', async () => {
    const device = await filledDevice();

    const restored = await restoreWithBooks(device, (books) => {
      const rest = books.filter((book) => book.id !== 'home');
      expect(rest).toHaveLength(1);
      return rest;
    });

    expect(restored.ok).toBe(true);
    expect(await bookRows(device.client)).toHaveLength(2);
    expect(await bookRows(device.client)).toContainEqual(HOME_ROW);
  });

  it('after a clear and a new business Book, the picker offers Home', async () => {
    const { database } = await clearedDevice();
    const book = newBusinessBook(
      { id: STUDIO, name: 'Studio', colour: null },
      await listBooks(database.client),
    );
    const result = await database.tracker.write(saveKeys.preference('book'), [
      createBookStatement(book, utcMillis(1)),
    ]);
    expect(result).toMatchObject({ saved: true });

    const offered = pickableBooks(await listBooks(database.client), STUDIO);
    expect(offered.map((one) => one.id)).toEqual(['home', STUDIO]);
  });

  it('a Device that has already lost Home gets it back at the next start', async () => {
    const { client } = await clearedDevice();
    // Stays a lost Home once the clear itself keeps it.
    await client.transaction([{ sql: "DELETE FROM books WHERE id = 'home'" }]);
    expect(await bookRows(client)).toEqual([]);

    const again = await open(client.exportImage());
    expect(await bookRows(again.client)).toEqual([HOME_ROW]);
  });

  it('after a clear, no business Book can take the name Home', async () => {
    const { database } = await clearedDevice();
    const checked = validateBook(
      { name: 'Home', colour: null },
      await listBooks(database.client),
      null,
    );
    expect(checked).toEqual({ ok: false, error: ['name-taken'] });
  });
});
