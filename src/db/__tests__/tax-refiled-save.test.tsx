// @vitest-environment jsdom
/** A period filed again when the save is kept, loses its answer or is pressed again (#706). */
import { type BookId, type CivilDate, utcMillis } from '@/domain';
import { expect, it, vi } from 'vitest';

import { planSaveTaxFiling } from '../repositories/tax-filing-save-repository';
import { planUnmarkTaxFiling } from '../repositories/tax-filing-unmark-repository';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { taxFilingStatement } from '../testing/tax-filing-fixture';
import { again, figures, openRefiled } from './tax-refiled-setup';
import { FILING } from './tax-convert-setup';

it('writes one filing with the last note once refusing storage recovers', async () => {
  const app = await openRefiled();
  await app.unmark();
  app.refuse();
  const filing = again('n1');
  await expect(app.save(filing)).rejects.toThrow();
  await expect(app.save({ ...filing, note: 'typed later' })).rejects.toThrow();
  await app.mend();

  expect(await app.live()).toMatchObject([{ id: FILING, note: 'typed later' }]);
  expect(await app.paid()).toEqual([12000]);
});

it('says saved when pressed again after a lost answer', async () => {
  const app = await openRefiled();
  await app.unmark();
  app.loseAnswer();
  const filing = again('n1');
  await expect(app.save(filing)).rejects.toThrow();

  expect(await app.save({ ...filing, note: 'pressed again' })).toMatchObject({ kind: 'saved' });

  expect(await app.live()).toMatchObject([{ id: FILING, note: 'pressed again' }]);
  expect(await app.paid()).toEqual([12000]);
});

it('says saved when pressed again after the check of the save failed', async () => {
  const app = await openRefiled();
  await app.unmark();
  const { client } = app.database;
  const read = client.query.bind(client);
  const write = app.client.transaction.bind(app.client);
  app.client.transaction = async (statements) => {
    await write(statements);
    app.client.transaction = write;
    vi.spyOn(client, 'query').mockRejectedValue(new Error('cannot read'));
  };
  const filing = again('n1');
  await expect(app.save(filing)).rejects.toThrow();
  vi.mocked(client.query).mockImplementation(read);

  expect(await app.save({ ...filing, note: 'pressed again' })).toMatchObject({ kind: 'saved' });

  expect(await app.live()).toMatchObject([{ id: FILING, note: 'pressed again' }]);
}, 20_000);

const SHOP = 'shop' as BookId;

/** Shop's filing unmarked, and its id now that of another return. */
async function openIdTaken() {
  const app = await openRefiled(bookSeed([testBook({ id: SHOP, name: 'Shop' })]));
  await app.run(`UPDATE tax_filings SET book_id = 'shop'`);
  await app.unmark();
  await app.works([taxFilingStatement(again(FILING, { createdAt: utcMillis(5) }))]);
  return app;
}

const liveIds = async (app: Awaited<ReturnType<typeof openIdTaken>>) =>
  (await app.live()).map(({ id }) => id).sort();

it('files once under a new id when the answer is lost and Save is pressed again', async () => {
  const app = await openIdTaken();
  app.loseAnswer();
  const filing = again('n1', { bookId: SHOP });
  await expect(app.save(filing)).rejects.toThrow();

  expect(await app.save(filing)).toMatchObject({ kind: 'saved' });

  expect(await liveIds(app)).toEqual(['n1', FILING]);
});

it('files once under a new id when the save waits and is tried again', async () => {
  const app = await openIdTaken();
  app.refuse();
  const filing = again('n1', { bookId: SHOP });
  await expect(app.save(filing)).rejects.toThrow();
  await expect(app.save(filing)).rejects.toThrow();
  await app.mend();

  expect(await liveIds(app)).toEqual(['n1', FILING]);
});

it('refuses a new window after the first one landed', async () => {
  const app = await openRefiled();
  await app.unmark();
  await app.save(again('n1'));

  expect(await app.save(again('n2'))).toMatchObject({ kind: 'already-filed' });

  expect(await app.live()).toMatchObject([{ id: FILING, note: 'note of n1' }]);
});

it('keeps the first of two windows that both wait, whole', async () => {
  const app = await openRefiled();
  await app.unmark();
  app.refuse();
  const filedOn = '2026-04-20' as CivilDate;
  await expect(app.save(again('n1', { filedOn }))).rejects.toThrow();
  const second = { filedOn: '2026-04-30' as CivilDate, filedFigures: figures(888) };
  await expect(app.save(again('n2', second))).rejects.toThrow();
  await app.mend();

  // Its date, note and figures are all the first window's: never a mix of both.
  expect(await app.live()).toMatchObject([
    { id: FILING, filedOn, note: 'note of n1', filedFigures: figures(777) },
  ]);
  expect(await app.paid()).toEqual([12000]);
});

it('refuses filing again while the unmark still waits', async () => {
  const app = await openRefiled();
  app.refuse();
  await expect(app.unmark()).rejects.toThrow();

  expect(await app.save(again('n1'))).toMatchObject({ kind: 'already-filed' });

  await app.mend();
  expect(await app.live()).toEqual([]);
});

it('is not taken away by an unmark that is written again late', async () => {
  const app = await openRefiled();
  const late = await planUnmarkTaxFiling(app.database.client, FILING, utcMillis(Date.now()), 'g');
  await app.unmark();
  await app.save(again('n1'));
  await app.works(late ?? []);

  expect(await app.live()).toMatchObject([{ id: FILING, note: 'note of n1' }]);
});

it('still takes an edit of the date, the note and the figures of a stored filing', async () => {
  const app = await openRefiled();
  await app.unmark();
  await app.save(again('n1'));
  const [stored] = await app.live();
  if (stored === undefined) throw new Error('not filed');
  const filedOn = '2026-04-30' as CivilDate;

  const edit = { ...stored, filedOn, note: 'by post' };
  app.loseAnswer();
  await expect(app.save(edit, false, figures(999))).rejects.toThrow();

  // Pressed again after the lost answer.
  expect(await app.save(edit, false, figures(999))).toEqual({ kind: 'saved' });

  const { id, createdAt } = stored;
  expect(await app.live()).toMatchObject([
    { id, createdAt, filedOn, note: 'by post', filedFigures: figures(999) },
  ]);
});

it('takes no edit of the unmarked filing that is written late', async () => {
  const app = await openRefiled();
  const [first] = await app.live();
  if (first === undefined) throw new Error('not filed');
  const edit = { filing: { ...first, note: 'of the first' }, isNew: false };
  const late = await planSaveTaxFiling(app.database.client, edit, utcMillis(Date.now()));
  await app.unmark();
  await app.save(again('n1'));
  await app.works(late.statements);

  expect(await app.live()).toMatchObject([{ id: FILING, note: 'note of n1' }]);
});
