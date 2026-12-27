// @vitest-environment jsdom
/** Which id a period filed again takes, by what is left in Recently Deleted (#706). */
import {
  type BookId,
  type CivilDate,
  type EntryId,
  type MinorUnits,
  type TaxFilingId,
  utcMillis,
} from '@/domain';
import { expect, it } from 'vitest';

import { emptyAllStatements } from '../repositories/recently-deleted-restore';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { entrySeed } from '../testing/seeds';
import { taxFilingStatement } from '../testing/tax-filing-fixture';
import { again, openRefiled } from './tax-refiled-setup';
import { expense, FILING } from './tax-convert-setup';

type App = Awaited<ReturnType<typeof openRefiled>>;

const empty = async (app: App) =>
  app.works(emptyAllStatements(await app.bin(), utcMillis(Date.now())));

it('keeps the filing and its payment when the old item is emptied afterwards', async () => {
  const app = await openRefiled();
  await app.unmark();
  await app.save(again('n1'));
  await empty(app);

  expect(await app.live()).toMatchObject([{ id: FILING }]);
  expect(await app.paid()).toEqual([12000]);
});

it('takes a new id when the old item has left Recently Deleted: the known limit', async () => {
  const app = await openRefiled();
  await app.unmark();
  await empty(app);
  await app.save(again('n1'));

  expect(await app.live()).toMatchObject([{ id: 'n1' }]);
  expect(await app.paid()).toEqual([null]);
});

it('keeps the old id when the item is emptied between the read and the write', async () => {
  const app = await openRefiled();
  await app.unmark();
  app.beforeNextWrite(() => empty(app));

  expect(await app.save(again('n1'))).toMatchObject({ kind: 'saved' });

  expect(await app.bin()).toEqual([]);
  expect(await app.live()).toMatchObject([{ id: FILING }]);
  expect(await app.paid()).toEqual([12000]);
});

it('keeps the old id while an item whose time has run out is still there', async () => {
  const app = await openRefiled();
  await app.unmark();
  await app.run('UPDATE recently_deleted SET deleted_at = 1');
  await app.save(again('n1'));

  expect(await app.paid()).toEqual([12000]);
});

it('is newer than its Delete Marker with a clock that was put back, through a Backup', async () => {
  const app = await openRefiled();
  await app.unmark();
  await app.run('UPDATE delete_markers SET deleted_at = deleted_at + 86400000');
  const [marker] = await app.database.client.query<{ deleted_at: number }>(
    `SELECT deleted_at FROM delete_markers WHERE table_name = 'tax_filings' AND row_id = 'q1'`,
  );
  await app.save(again('n1'));

  const [filing] = await app.live();
  expect(filing?.id).toBe(FILING);
  expect(filing?.updatedAt).toBe((marker?.deleted_at ?? 0) + 1);
  const file = JSON.stringify(await buildBackupSnapshot(app.database.client));
  expect(await restoreBackupSnapshot(app.database, { rawText: file })).toMatchObject({ ok: true });
  expect(await app.live()).toEqual([filing]);
  expect(await app.paid()).toEqual([12000]);
});

it.each([
  ['other dates', { periodEnd: '2026-04-30' as CivilDate }],
  ['another tax label', { taxLabel: 'PST' }],
])('takes a new id for %s', async (_name, over) => {
  const app = await openRefiled();
  await app.unmark();
  await app.save(again('n1', over));

  expect((await app.live()).map(({ id }) => id)).toEqual(['n1']);
});

it('takes the old id for the only business Book, the same return as all of them', async () => {
  const app = await openRefiled();
  await app.unmark();
  await app.save(again('n1', { bookId: 'studio' as BookId }));

  expect(await app.live()).toMatchObject([{ id: FILING, bookId: 'studio' }]);
  expect(await app.paid()).toEqual([12000]);
});

it('takes a new id for one of two business Books, the old one for both of them', async () => {
  const [studio, shop] = ['studio' as BookId, 'shop' as BookId];
  const app = await openRefiled(bookSeed([testBook({ id: shop, name: 'Shop' })]));
  await app.unmark();
  await app.save(again('n1', { bookId: studio }));
  expect(await app.live()).toMatchObject([{ id: 'n1', bookId: studio }]);

  await app.unmark('n1' as TaxFilingId);
  await app.save(again('n2', { bookId: shop }));
  expect(await app.live()).toMatchObject([{ id: 'n2', bookId: shop }]);
  await app.save(again('n3'));
  expect((await app.live()).map(({ id }) => id).sort()).toEqual(['n2', FILING]);
});

const older = 'q1' as TaxFilingId;
const newer = 'q1b' as TaxFilingId;
const secondPayment = entrySeed([
  expense({
    id: 'paid-b' as EntryId,
    kind: 'tax-settlement',
    categoryId: null,
    taxFilingId: newer,
    amount: 500 as MinorUnits,
  }),
]);

/** Two items of one return, as only an older app left them: `q1` first, then `q1b`. */
async function twoItems(more: Parameters<typeof openRefiled>[0] = []) {
  const app = await openRefiled(more);
  await app.unmark(older);
  await app.works([
    taxFilingStatement(
      again(newer, { createdAt: utcMillis(2), filedFigures: null, updatedAt: utcMillis(2) }),
    ),
  ]);
  await app.unmark(newer);
  await app.run("UPDATE recently_deleted SET deleted_at = 1 WHERE id LIKE '%:q1'");
  return app;
}

it('takes the older of two old filings when only that one has a payment', async () => {
  const app = await twoItems();
  await app.save(again('n1'));

  expect((await app.live()).map(({ id }) => id)).toEqual([older]);
  expect(await app.paid()).toEqual([12000]);
});

it('takes the newest of two old filings that both have a payment', async () => {
  const app = await twoItems(secondPayment);
  await app.save(again('n1'));

  expect((await app.live()).map(({ id }) => id)).toEqual([newer]);
  expect(await app.paid()).toEqual([500]);
});
