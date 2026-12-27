// @vitest-environment jsdom
/** What was saved later is not undone by an older press or an older window (#706). */
import type { CivilDate, FiledFigures, TaxFiling } from '@/domain';
import { expect, it, vi } from 'vitest';

import { again, figures, openRefiled } from './tax-refiled-setup';

type App = Awaited<ReturnType<typeof openRefiled>>;

it.each([true, false])(
  'keeps a later edit when the first save is retried; filed before: %s',
  async (before) => {
    const app = await openRefiled();
    if (before) await app.unmark();
    else await app.run("DELETE FROM tax_filings WHERE id = 'q1'");
    const works = app.works;
    let calls = 0;
    // The first save lands but its answer is lost; its retry beside the edit is refused.
    app.client.transaction = async (statements) => {
      calls += 1;
      if (calls === 1) {
        await works(statements);
        throw new Error('answer lost');
      }
      if (calls === 2) throw new Error('busy');
      return works(statements);
    };
    await expect(app.save(again('n1'))).rejects.toThrow();
    const [row] = await app.live();
    if (row === undefined) throw new Error('not filed');
    try {
      await app.save({ ...row, note: 'edited later' }, false);
    } catch {
      // Kept for later.
    }
    await app.database.tracker.flush();

    expect(await app.live()).toMatchObject([{ note: 'edited later' }]);
  },
);

const later = { filedOn: '2026-04-30' as CivilDate, note: 'pressed again' };

/** Loses the answer of the first press, or of the read that checks it, then presses once more. */
async function pressTwice(app: App, lose: 'refused' | 'answer' | 'check') {
  const filing = again('n1');
  const { client } = app.database;
  const read = client.query.bind(client);
  if (lose === 'refused') app.refuse();
  if (lose === 'answer') app.loseAnswer();
  if (lose === 'check') {
    const write = app.client.transaction.bind(app.client);
    app.client.transaction = async (statements) => {
      await write(statements);
      app.client.transaction = write;
      vi.spyOn(client, 'query').mockRejectedValue(new Error('cannot read'));
    };
  }
  await expect(app.save(filing)).rejects.toThrow();
  if (lose === 'check') vi.mocked(client.query).mockImplementation(read);
  const second = app.save({ ...filing, ...later });
  if (lose !== 'refused') return second;
  await expect(second).rejects.toThrow();
  await app.mend();
  return undefined;
}

it.each(['refused', 'answer', 'check'] as const)(
  'takes the new date and note of a second press; first one: %s',
  async (lose) => {
    const app = await openRefiled();
    await app.unmark();

    await pressTwice(app, lose);

    expect(await app.live()).toMatchObject([later]);
    expect(await app.paid()).toEqual([12000]);
  },
  20_000,
);

it('takes a second press when the stamp stands above the old Delete Marker', async () => {
  const app = await openRefiled();
  await app.unmark();
  // As after a clock that was put back.
  await app.run('UPDATE delete_markers SET deleted_at = deleted_at + 100000000');

  expect(await pressTwice(app, 'answer')).toMatchObject({ kind: 'saved' });

  expect(await app.live()).toMatchObject([later]);
});

it.each([
  ['right', 0],
  ['behind the Delete Marker', 100000000],
])(
  'writes nothing when a retry changes nothing, so a second press lands; clock: %s',
  async (_clock, ahead) => {
    const app = await openRefiled();
    await app.unmark();
    await app.run(`UPDATE delete_markers SET deleted_at = deleted_at + ${String(ahead)}`);
    const filing = again('n1');
    app.loseAnswer();
    await expect(app.save(filing)).rejects.toThrow();
    const landed = await app.live();

    await app.mend();
    expect(await app.live()).toEqual(landed);
    expect(await app.save(filing)).toMatchObject({ kind: 'saved' });
    expect(await app.live()).toEqual(landed);

    expect(await app.save({ ...filing, ...later })).toMatchObject({ kind: 'saved' });
    expect(await app.live()).toMatchObject([later]);
  },
);

/** The edit window is open on the first filing; another tab unmarks it and files again. */
async function editOldWindow(late: boolean, replaced?: FiledFigures) {
  const app = await openRefiled();
  const [first] = await app.live();
  if (first === undefined) throw new Error('not filed');
  const edit: TaxFiling = { ...first, note: 'of the first' };
  const fileAgain = async () => {
    await app.unmark();
    await app.save(again('n1'));
  };
  if (late) app.beforeNextWrite(fileAgain);
  else {
    await fileAgain();
    // Refused by the read alone: a write would throw here.
    app.refuse();
  }
  const result = await app.save(edit, false, replaced);
  return { app, result };
}

it.each([
  ['before Save', false, undefined],
  ['between the read and the write', true, undefined],
  ['before Save, with new figures', false, figures(999)],
  ['between the read and the write, with new figures', true, figures(999)],
])('refuses the edit of a filing filed again %s', async (_when, late, replaced) => {
  const { app, result } = await editOldWindow(late, replaced);

  expect(result).toEqual({ kind: 'filing-gone' });
  expect(await app.live()).toMatchObject([{ note: 'note of n1', filedFigures: figures(777) }]);
});
