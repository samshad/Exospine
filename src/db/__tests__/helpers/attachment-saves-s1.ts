/** What S1 needs beside `attachment-saves.tsx`: the stored outcome, a held upload, a power cut. */
import { waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import { utcMillis } from '@/domain';

import type { Statement } from '../../client/db-client';
import { createAccountStatements } from '../../repositories/accounts-repository';
import { insertMarkerStatement } from '../../repositories/marker-statements';
import { binAccount } from '../../testing/bin-fixture';
import type { Saves } from './attachment-saves';
import { links, money, SAVINGS } from './attachment-saves-rows';
import { attachmentsOn } from './sync-attachments';
import { storeOf } from './sync-uploads';

export const EDITED = 'e1 posted 5000 outflow default 2026-12-05 -';

export const stored = async (app: Saves) => ({
  money: await money(app.device),
  links: await links(app.device),
});

export const attachmentId = async (app: Saves, fileName: string) =>
  String((await attachmentsOn(app.device)).find((row) => row.file_name === fileName)?.id);

/** Who holds an upload: 'editor' is on the form, 'saving' is named by a save. */
export const ownerOf = (app: Saves, id: string) =>
  storeOf(app.device)
    .getUploads()
    .find((one) => one.id === id)?.owner.kind;

/** A finished upload with the way to close its editor. */
export async function heldUpload(app: Saves, name: string) {
  const upload = app.pick(name);
  await waitFor(() => {
    expect(app.stateOf(upload.id)).toBe('done');
  });
  return upload;
}

const MONEY_WRITE = /\b(entries|entry_attachments)\b/;

/**
 * Puts a switch between the Device and its database, by starting the Device again: call it before
 * any upload. It counts the statements of the writes of money and photos. After `cutAfter(n)` the
 * write that passes n of them runs only so far and fails, and so does every later one, until `mend`.
 * `seen` is what was stored after each such write that went through.
 */
export async function powerSwitch(app: Saves) {
  const { disk } = app.device;
  const wrap = disk.wrap.bind(disk);
  const seen: Awaited<ReturnType<typeof stored>>[] = [];
  let sent = 0;
  let left = Infinity;
  disk.wrap = (client, life) =>
    wrap(
      {
        query: (sql, params) => client.query(sql, params),
        close: () => client.close(),
        async transaction(statements: readonly Statement[], options) {
          if (!statements.some(({ sql }) => MONEY_WRITE.test(sql))) {
            return client.transaction(statements, options);
          }
          sent += statements.length;
          if (statements.length <= left) {
            left -= statements.length;
            await client.transaction(statements, options);
            seen.push(await stored(app));
            return;
          }
          const stop = { sql: 'SELECT * FROM power_cut', params: [] };
          const part = [...statements.slice(0, left), stop];
          left = 0;
          await client.transaction(part, options).catch(() => undefined);
          throw new Error('disk busy');
        },
      },
      life,
    );
  await app.device.restart({ signIn: true });
  app.remount();
  return {
    seen,
    sent: () => sent,
    cutAfter: (count: number) => {
      left = count;
    },
    mend: () => {
      left = Infinity;
    },
  };
}

/**
 * Just before the next write of a new Entry, the Savings Account is deleted past every rule, as by
 * another writer.
 */
export const deleteSavingsBeforeRetry = (app: Saves) => {
  app.device.disk.meanwhile(/INSERT INTO entries/i, async (client) => {
    await client.transaction(
      [
        { sql: 'DELETE FROM accounts WHERE id = ?', params: [SAVINGS] },
        insertMarkerStatement({
          id: 'm-sav',
          tableName: 'accounts',
          rowId: SAVINGS,
          deletedAt: utcMillis(50_000),
        }),
      ],
      { unchecked: true },
    );
  });
};

export const bringSavingsBack = (app: Saves) =>
  app.device.save('account:restore-sav', [
    { sql: 'DELETE FROM delete_markers WHERE id = ?', params: ['m-sav'] },
    ...createAccountStatements(binAccount(SAVINGS), null, utcMillis(1000)),
  ]);
