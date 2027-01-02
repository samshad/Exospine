// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { Attachment } from '../../attachments/attachment';
import { utcMillis } from '../../dates/instant';
import {
  encodeEntriesCsv,
  formatAttachmentsCell,
  parseCsvRow,
  parseCsvText,
  readAttachmentsCell,
} from '../index';
import { cellOf, driveId, item, items, stored } from './csv-attachments-fixtures';
import { checking, homeBook, mustOk, newerStandard } from './csv-roundtrip-fixtures';

describe('writing the attachments cell', () => {
  it('writes one Attachment as the id, name, type and size of its file', () => {
    expect(formatAttachmentsCell([stored('1AbCdEfGhIj', 'Receipt.pdf', 48213)])).toBe(
      '[{"id":"1AbCdEfGhIj","name":"Receipt.pdf","type":"application/pdf","size":48213}]',
    );
  });

  it('writes several oldest first, whatever their Drive ids', () => {
    // Handed over newest first.
    const list = [
      { ...stored('aaaaaaaaaaa', 'Newer.pdf', 1), createdAt: utcMillis(4000) },
      stored('zzzzzzzzzzz', 'Older.pdf', 2),
    ];

    expect(formatAttachmentsCell(list)).toBe(
      '[{"id":"zzzzzzzzzzz","name":"Older.pdf","type":"application/pdf","size":2},' +
        '{"id":"aaaaaaaaaaa","name":"Newer.pdf","type":"application/pdf","size":1}]',
    );
  });

  it('leaves the cell empty without an Attachment', () => {
    expect(formatAttachmentsCell([])).toBe('');
  });

  it('keeps quotes, commas, line breaks and an emoji through a whole file', () => {
    const names = ['The "big" one.pdf', 'a,b;c.pdf', 'line\r\nbreak\nhere.pdf', 'Lunch 🍕.pdf'];
    const attachments: Attachment[] = names.map((name, i) => stored(driveId(i), name, 10 + i));

    const csv = encodeEntriesCsv([
      {
        entry: newerStandard,
        account: checking,
        category: null,
        subcategory: null,
        book: homeBook,
        attachments,
      },
    ]);
    const table = mustOk(parseCsvText(csv));
    expect(table.rows).toHaveLength(1);
    const [line] = table.rows;
    if (line === undefined) throw new Error('no row');
    const row = mustOk(parseCsvRow(line, { headers: table.headers, format: 'v1' }));

    expect(row.attachments.map((a) => a.fileName)).toEqual(names);
    expect(row.attachments.map((a) => a.driveFileId)).toEqual([0, 1, 2, 3].map(driveId));
    expect(row.attachmentsLeftOut).toBe(0);
    expect(row.amount).toBe(1150);
  });
});

describe('reading the attachments cell', () => {
  const kept = (...list: readonly unknown[]) => readAttachmentsCell(cellOf(...list));

  it('gives the file of an item and ignores other keys', () => {
    expect(kept(item(1, { folder: 'x', createdAt: 5, entryId: 'e-9' }))).toEqual({
      attachments: [
        {
          driveFileId: driveId(1),
          fileName: 'Receipt 1.pdf',
          mediaType: 'application/pdf',
          size: 1001,
        },
      ],
      attachmentsLeftOut: 0,
    });
  });

  it.each([
    ['a name of 1 character', { name: 'a' }],
    ['a name of 255 characters', { name: 'n'.repeat(255) }],
    ['an empty type', { type: '' }],
    ['a type of 127 characters', { type: 't'.repeat(127) }],
    ['a size of 0', { size: 0 }],
    ['a size of 10 GiB', { size: 10737418240 }],
    ['a Drive id of 10 characters', { id: 'a'.repeat(10) }],
    ['a Drive id of 128 characters', { id: 'a'.repeat(128) }],
  ])('keeps %s', (_what, changed) => {
    const read = kept(item(1, changed));

    expect(read.attachments).toHaveLength(1);
    expect(read.attachmentsLeftOut).toBe(0);
  });

  it.each<[string, unknown]>([
    ['a name of 256 characters', item(1, { name: 'n'.repeat(256) })],
    ['an empty name', item(1, { name: '' })],
    ['a name that is not a text', item(1, { name: 7 })],
    ['a type of 128 characters', item(1, { type: 't'.repeat(128) })],
    ['a type that is not a text', item(1, { type: null })],
    ['a size of 10 GiB and one byte', item(1, { size: 10737418241 })],
    ['a negative size', item(1, { size: -1 })],
    ['a size with a fraction', item(1, { size: 1.5 })],
    ['a size as a text', item(1, { size: '48213' })],
    ['a Drive id of 9 characters', item(1, { id: 'a'.repeat(9) })],
    ['a Drive id of 129 characters', item(1, { id: 'a'.repeat(129) })],
    ['a Drive id with a slash', item(1, { id: '1AbCd/EfGhIj' })],
    ['a missing id', item(1, { id: undefined })],
    ['a missing name', item(1, { name: undefined })],
    ['a missing type', item(1, { type: undefined })],
    ['a missing size', item(1, { size: undefined })],
    ['a text instead of an item', 'Receipt.pdf'],
    ['a number instead of an item', 5],
    ['null instead of an item', null],
    ['a list instead of an item', []],
  ])('leaves out and counts %s, and keeps the good item beside it', (_what, bad) => {
    const read = kept(bad, item(2));

    expect(read.attachments.map((a) => a.driveFileId)).toEqual([driveId(2)]);
    expect(read.attachmentsLeftOut).toBe(1);
  });

  it('leaves a repeated Drive id out once for each repeat', () => {
    const read = kept(item(1), item(1), item(2), item(1, { name: 'Other name.pdf' }));

    // Which of the two names stays for the first file is not said.
    expect(read.attachments.map((a) => a.driveFileId)).toEqual([driveId(1), driveId(2)]);
    expect(read.attachmentsLeftOut).toBe(2);
  });

  it.each([
    [50, 0],
    [51, 1],
    [53, 3],
  ])('keeps the first 50 of %i good items', (count, leftOut) => {
    const read = kept(...items(count));

    expect(read.attachments.map((a) => a.driveFileId)).toEqual(items(50).map((i) => i.id));
    expect(read.attachmentsLeftOut).toBe(leftOut);
  });

  it('does not let bad and repeated items use up the 50', () => {
    const read = kept(item(1), null, item(1), item(60, { size: -1 }), ...items(50).slice(1));

    expect(read.attachments.map((a) => a.driveFileId)).toEqual(items(50).map((i) => i.id));
    expect(read.attachmentsLeftOut).toBe(3);
  });

  it.each([
    ['broken JSON', '[{"id":"1AbCdEfGhIj"'],
    ['a plain file name', 'Receipt.pdf'],
    ['one item without a list', JSON.stringify(item(1))],
    ['a number', '42'],
    ['a JSON text', '"Receipt.pdf"'],
    ['null', 'null'],
  ])('counts a cell that holds %s as one', (_what, cell) => {
    expect(readAttachmentsCell(cell)).toEqual({ attachments: [], attachmentsLeftOut: 1 });
  });

  it.each([
    ['an empty cell', ''],
    ['an empty list', '[]'],
  ])('counts nothing for %s', (_what, cell) => {
    expect(readAttachmentsCell(cell)).toEqual({ attachments: [], attachmentsLeftOut: 0 });
  });
});
