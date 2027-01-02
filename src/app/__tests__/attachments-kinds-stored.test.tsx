/**
 * Where a file is stored on a Balance Correction and a Transfer (#36 stories 30 and 31; plan
 * section 2, "A Transfer").
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createEntryStatement } from '../../db/repositories/entries-repository';
import { groceries } from '../../db/__tests__/helpers/attachment-saves-rows';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  endAttachments,
  findRow,
  openAttachments,
  openMoreOptions,
  pick,
  save,
} from './helpers/attachment-screen';
import { listed, uploaded } from './helpers/attachment-t2';
import { SLOW } from './helpers/sync-screen';

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

const OTHER = 'other posted 777 outflow default 2026-11-03 -';

describe('Attachments on a Balance Correction', () => {
  it('stores an added file with the Entry and leaves its amount', async () => {
    const correction = groceries({
      id: 'bc' as ReturnType<typeof groceries>['id'],
      kind: 'balance-correction',
      title: 'Balance correction',
      amount: 5000 as ReturnType<typeof groceries>['amount'],
    });
    const app = await openAttachments(world, 'entry', {
      more: [createEntryStatement(correction)],
      path: '/entries/bc',
    });

    await pick(app.user, 'File', { name: 'count.png' });
    await uploaded(app, 'count.png');
    await save(app.user);

    await waitFor(async () => {
      expect((await app.read()).links).toEqual(['bc count.png', 'other other.pdf']);
    }, SLOW);
    const { entries, trashed } = await app.read();
    expect([...entries].sort()).toEqual([
      'bc posted 5000 outflow default 2026-12-05 -',
      'e1 posted 4500 outflow default 2026-12-05 -',
      OTHER,
    ]);
    expect(trashed).toEqual([]);
  });
});

describe('Attachments on a Transfer', () => {
  it.each([
    { storedOn: 'g1-out', path: '/entries/g1-out' },
    { storedOn: 'g1-out', path: '/entries/g1-in' },
    { storedOn: 'g1-in', path: '/entries/g1-out' },
    { storedOn: 'g1-in', path: '/entries/g1-in' },
  ])('shows the file of $storedOn once when opened at $path', async ({ storedOn, path }) => {
    await openAttachments(world, 'transfer', {
      stored: [{ name: 'slip.pdf', entryId: storedOn }],
      path,
    });

    await findRow('slip.pdf');
    expect(listed()).toHaveLength(1);
  });

  it('stores a file of a new Transfer once, on the From half', async () => {
    const app = await openAttachments(world, 'newEntry');
    await app.user.click(screen.getByRole('tab', { name: 'Transfer' }));
    await app.user.click(await screen.findByRole('combobox', { name: 'From' }, SLOW));
    await app.user.click(await screen.findByRole('option', { name: /Cash/ }));
    await app.user.click(screen.getByRole('combobox', { name: 'To' }));
    await app.user.click(await screen.findByRole('option', { name: /sav/ }));
    await app.user.type(screen.getByLabelText('Amount'), '12');
    await openMoreOptions(app.user);

    await pick(app.user, 'File', { name: 'slip.png' });
    await uploaded(app, 'slip.png');
    await save(app.user);

    await waitFor(async () => {
      expect((await app.read()).links).toHaveLength(2);
    }, SLOW);
    const { entries, links } = await app.read();
    const from = entries.find((line) => line.includes(' 1200 outflow default '));
    const fromId = from?.split(' ')[0] ?? '';
    expect(entries.filter((line) => line.includes(' 1200 '))).toHaveLength(2);
    expect(links).toEqual([`${fromId} slip.png`, 'other other.pdf'].sort());
  });

  it('keeps the file of a Standard Entry that is made a Transfer', async () => {
    const app = await openAttachments(world, 'entry', { stored: [{ name: 'receipt.pdf' }] });

    await app.user.click(screen.getByRole('tab', { name: 'Transfer' }));
    await app.user.click(await screen.findByRole('combobox', { name: 'To' }, SLOW));
    await app.user.click(await screen.findByRole('option', { name: /sav/ }));
    await openMoreOptions(app.user);
    await findRow('receipt.pdf');
    await save(app.user);

    await waitFor(async () => {
      const halves = (await app.read()).entries.filter((line) => line.includes(' 4500 '));
      expect(halves).toHaveLength(2);
    }, SLOW);
    const { links, removed, trashed } = await app.read();
    expect(links).toEqual(['e1 receipt.pdf', 'other other.pdf']);
    expect(removed).toEqual([]);
    expect(trashed).toEqual([]);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    }, SLOW);
    await app.router.navigate('/entries/e1');
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' }, SLOW);
    await within(dialog).findByRole('combobox', { name: 'From' }, SLOW);
    await openMoreOptions(app.user);
    await findRow('receipt.pdf');
    expect(listed()).toHaveLength(1);
  });
});
