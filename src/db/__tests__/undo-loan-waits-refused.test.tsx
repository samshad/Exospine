/** Why an Undo of deleted Loan rows was refused when it was checked again, and that it is told once. */
import { expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { paid } from './undo-loan-setup';
import { deleted } from './undo-loan-waits-setup';

const refused = (items: number) => ({
  kind: 'failed',
  error: { refusal: 'above-limit', items },
});

it('says why to the press whose Undo does not fit beside one that waited', async () => {
  const { app, undo, keep, flush } = await deleted({
    a: [paid('a', 40000)],
    b: [paid('b', 40000)],
  });
  await keep('a');
  await expect(undo('b')).rejects.toMatchObject(refused(1).error);
  await flush();
  expect(app.late).toEqual([]);
  expect(await app.entries()).toEqual(['a', 'first', 'start']);
});

it('says why once when both Undos waited and do not fit together', async () => {
  const { app, keep, flush } = await deleted({ a: [paid('a', 40000)], b: [paid('b', 40000)] });
  await keep('a');
  await keep('b');
  await flush();
  expect(app.late).toMatchObject([refused(1)]);
  expect(await app.entries()).toEqual(['a', 'first', 'start']);
  expect(await app.bin()).toEqual(['b']);
});

it('brings no second payment back unchecked when the first was restored alone at the same stamp', async () => {
  const { app, keep, flush, meanwhile, restoredMeanwhile } = await deleted({
    g: [paid('a', 20000), paid('b', 20000)],
  });
  // Deleted on a Device whose clock is ahead: every restore gets the same stamp, 1 ms later.
  await meanwhile({ sql: 'UPDATE recently_deleted SET deleted_at = deleted_at + 3600000' });
  await keep('g');
  // The Undo starts with the last id, `b`; its marker is there now, with the stamp of the Undo.
  await restoredMeanwhile('g', 'b');
  await meanwhile(createEntryStatement(paid('new', 20000)));
  await flush();
  expect(await app.entries()).toEqual(['b', 'first', 'new', 'start']);
  expect(await app.bin()).toEqual(['a']);
  expect(app.late).toMatchObject([refused(1)]);
});
