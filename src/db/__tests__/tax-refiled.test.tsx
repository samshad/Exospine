// @vitest-environment jsdom
/** A period unmarked and filed again keeps its payments, and only one of the two filings lives (#706). */
import { expect, it } from 'vitest';

import { RefusedUndoError } from '../repositories/restore-guards-rows';
import { listTaxPaid } from '../repositories/tax-settlement-repository';
import { again, figures, openRefiled } from './tax-refiled-setup';
import { expense, FILING } from './tax-convert-setup';

it('keeps the payment and shows the new figures and note', async () => {
  const app = await openRefiled();
  await app.unmark();

  expect(await app.save(again('n1'))).toMatchObject({ kind: 'saved' });

  expect(await app.live()).toMatchObject([
    { id: FILING, note: 'note of n1', filedFigures: figures(777) },
  ]);
  expect(await app.paid()).toEqual([12000]);
  // The first filing's figures and note stay in Recently Deleted.
  expect(await app.bin()).toHaveLength(1);
});

it('changes nothing on the Undo pressed after filing again', async () => {
  const app = await openRefiled();
  const item = await app.unmark();
  await app.save(again('n1'));

  await expect(app.undo(item)).rejects.toBeInstanceOf(RefusedUndoError);

  expect(await app.live()).toMatchObject([{ note: 'note of n1' }]);
  expect(await app.bin()).toHaveLength(1);
});

it('keeps the old filing whole when the Undo lands just before filing again', async () => {
  const app = await openRefiled();
  const item = await app.unmark();
  app.beforeNextWrite(() => app.undo(item));

  expect(await app.save(again('n1'))).toMatchObject({ kind: 'already-filed' });

  expect(await app.live()).toMatchObject([{ id: FILING, note: null, filedFigures: null }]);
});

it('refuses the Undo, whole, when filing again lands just before it', async () => {
  const app = await openRefiled();
  const item = await app.unmark();
  app.beforeNextWrite(() => app.save(again('n1')));

  await expect(app.undo(item)).rejects.toBeInstanceOf(RefusedUndoError);

  expect(await app.live()).toMatchObject([{ note: 'note of n1' }]);
  expect(await app.bin()).toHaveLength(1);
});

it('brings back one of two items of one return and refuses the other', async () => {
  const app = await openRefiled();
  const first = await app.unmark();
  await app.save(again('n1'));
  expect(await app.restore(first)).toMatchObject({ kind: 'refused' });

  const second = await app.unmark();
  expect(await app.bin()).toHaveLength(2);
  expect(await app.restore(first)).toEqual({ kind: 'restored' });
  expect(await app.restore(second)).toMatchObject({ kind: 'refused' });
  expect(await app.paid()).toEqual([12000]);

  await app.unmark();
  await app.save(again('n2'));
  expect(await app.live()).toMatchObject([{ id: FILING, note: 'note of n2' }]);
  expect(await app.paid()).toEqual([12000]);
});

it('finds an expense made a payment while the period was being unmarked', async () => {
  const app = await openRefiled([], false);
  app.beforeNextWrite(() => app.unmark());
  const made = await app.make({ entry: expense(), filingId: FILING });
  expect(await app.stored()).toMatchObject({ kind: 'tax-settlement', tax_filing_id: FILING });

  await app.save(again('n1'));

  expect((await listTaxPaid(app.database.client)).get(FILING)).toEqual([
    { currency: 'CAD', paid: 12000 },
  ]);
  expect(await app.paid()).toEqual([12000]);
  if (made.kind !== 'made') throw new Error('not made');
  // Its own Undo needs no filing.
  expect(await app.undoPayment(made.undo)).toEqual({ kind: 'undone' });
  expect(await app.stored()).toMatchObject({ kind: 'standard', tax_filing_id: null });
});
