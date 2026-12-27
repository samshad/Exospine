/** #702: a Restore drops the watch on counted balances, in one batch with the rows. */
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { buildRestoreStatements } from '../snapshot/restore-statements';
import { type Answers, CHQ, D25, openAnswers } from './counted-answer-setup';
import { figures, open } from './counted-questions-setup';

const backup = (app: Answers) => buildBackupSnapshot(app.client, { exportedAt: 1 });

async function restore(app: Answers, file: Awaited<ReturnType<typeof backup>>) {
  const result = await restoreBackupSnapshot(app.database, { rawText: JSON.stringify(file) });
  expect(result.ok).toBe(true);
}

describe('a Restore and the counted balances', () => {
  it('drops an open question, and the next older Entry asks about the restored balance', async () => {
    const app = await openAnswers();
    await app.older();
    const view = open(app);
    await view.settled();
    expect(figures(view)).toEqual([[CHQ, 9000, 8500]]);

    await restore(app, await backup(app));
    await view.refresh();
    await view.settled();
    expect(figures(view)).toEqual([]);

    await app.older();
    await view.refresh();
    await view.settled();
    expect(figures(view)).toEqual([[CHQ, 8500, 8000]]);
  });

  it('asks nothing when the file holds the same count with another sum before that day', async () => {
    const app = await openAnswers();
    const extra = await app.older();
    const file = await backup(app);
    await app.client.transaction([{ sql: 'DELETE FROM entries WHERE id = ?', params: [extra.id] }]);
    const view = open(app);
    await view.settled();
    expect(figures(view)).toEqual([]);

    await restore(app, file);
    await view.refresh();
    await view.settled();
    expect(figures(view)).toEqual([]);
  });

  it('drops the watch in the one write that brings the rows', async () => {
    const app = await openAnswers();
    const file = await backup(app);
    const works = app.client.transaction.bind(app.client);
    app.client.transaction = async (...sent) => {
      app.refuse();
      return works(...sent);
    };

    await restore(app, file);

    expect(await app.text()).toBeNull();
  });

  it('a write of the watch that was on its way finds it gone, and writes nothing', async () => {
    const app = await openAnswers();
    const file = await backup(app);
    const watch = await app.text();
    await app.count(8000, D25);
    const { client } = app.database;
    const read = client.query.bind(client);
    let letGo: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      letGo = done;
    });
    let held = 0;
    client.query = async (...asked) => {
      const rows = await read(...asked);
      if (asked[0].includes('WITH counts') && ++held === 1) await gate;
      return rows as never;
    };
    const texts: (string | null)[] = [];
    const works = app.client.transaction.bind(app.client);
    app.client.transaction = async (...sent) => {
      await works(...sent);
      texts.push(await app.text());
    };
    const view = open(app);
    await waitFor(() => {
      expect(held).toBe(1);
    });

    await restore(app, file);
    letGo();
    await view.settled();

    // The Restore, the late write, then the watch of the restored rows.
    expect(texts).toEqual([null, null, watch]);
    expect(figures(view)).toEqual([]);
  });

  it('keeps the watch when storage refuses the Restore', async () => {
    const app = await openAnswers();
    const watch = await app.text();
    const file = await backup(app);
    app.refuse();

    const result = await restoreBackupSnapshot(app.database, { rawText: JSON.stringify(file) });

    expect(result.ok).toBe(false);
    expect(await app.text()).toBe(watch);
  });

  it('keeps the watch when a row fails and all of the Restore is rolled back', async () => {
    const app = await openAnswers();
    const watch = await app.text();
    const file = await backup(app);
    const [first] = file.data.entries;
    if (!first) throw new Error('no entry');
    // The same id twice. The schema has no foreign keys a row could break.
    const entries = [...file.data.entries, first];
    const statements = buildRestoreStatements(
      { ...file, data: { ...file.data, entries } },
      null,
      null,
    );

    await expect(app.client.transaction(statements, { unchecked: true })).rejects.toThrow();

    expect(await app.text()).toBe(watch);
    expect(await app.client.query('SELECT id FROM entries')).toHaveLength(file.data.entries.length);
  });
});
