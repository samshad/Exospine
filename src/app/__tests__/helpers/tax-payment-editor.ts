/** A stored tax payment or refund, opened in its editor over storage a test can break (#706). */
import type { Statement } from '@/db';
import { entrySeed } from '@/db/testing';
import type { CivilDate, Entry, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';
import { ONBOARDED } from './render-app';
import { account } from './tax-payment';
import { settled } from './tax-payment-seed';
import { taxSeed } from './tax-entry-seed';
import { q3 } from './tax-filing-screen';

export const ID = 'tax-1' as EntryId;
const now = new Date();
const two = (part: number) => String(part).padStart(2, '0');
const TODAY =
  `${String(now.getFullYear())}-${two(now.getMonth() + 1)}-${two(now.getDate())}` as CivilDate;

export const payment = (over: Partial<Entry> = {}, amount = 12000) =>
  settled(amount, {
    id: ID,
    title: 'Tax payment, Q3 2026',
    occurredOn: TODAY,
    ...over,
  });

interface Options {
  readonly more?: readonly Statement[];
  readonly path?: string;
}

export async function openPayment(entry: Entry = payment(), { more = [], path }: Options = {}) {
  const app = await openKeptApp(path ?? `/entries/${ID}`, [
    // `openKeptApp` adds the onboarded rows itself.
    ...taxSeed(q3(), account('second', 'Savings'), ...entrySeed([entry]), ...more).slice(
      ONBOARDED.length,
    ),
  ]);
  if (path === undefined) await amount();
  const stored = async () =>
    await app.query<Record<string, string | number | null>>(
      `SELECT kind, direction, amount, account_id, book_id, tax_filing_id, occurred_on, title, note
       FROM entries WHERE id = ?`,
      [ID],
    );
  const press = async (name: string) => {
    await app.user.click(within(dialog()).getByRole('button', { name }));
    await app.settle();
  };
  const type = async (value: string) => {
    await app.user.clear(await amount());
    await app.user.type(await amount(), value);
  };
  return { ...app, stored, press, type };
}

export const dialog = () => screen.getByRole('dialog');

export const amount = async () =>
  within(await screen.findByRole('dialog')).findByLabelText<HTMLInputElement>('Amount');
