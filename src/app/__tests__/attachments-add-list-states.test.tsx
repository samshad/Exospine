/** #36 story 16; plan §8 F1 "States": the stored list still being read, or not read. */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as Repository from '@/db/repositories/attachments-repository';
import { listAttachments } from '@/db/repositories/attachments-repository';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  addButton,
  editorDialog,
  endAttachments,
  openAttachments,
  openMoreOptions,
  save,
  section,
} from './helpers/attachment-screen';
import { listedOf } from './helpers/attachment-t3';
import { SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));
vi.mock('@/db/repositories/attachments-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof Repository>();
  return { ...actual, listAttachments: vi.fn(actual.listAttachments) };
});

const read = vi.mocked(listAttachments);
const realRead = read.getMockImplementation();
const readAgain = () => {
  read.mockImplementation((...args) => {
    if (!realRead) throw new Error('no real read (test)');
    return realRead(...args);
  });
};

const world = createWorld();
afterEach(() => {
  endAttachments(world);
  readAgain();
});

const NAMES = ['receipt.pdf', 'warranty.pdf'];
const FAILED = 'Could not load attachments.';
const skeleton = () =>
  section().querySelector('.animate-pulse, [aria-busy="true"], [aria-label^="Loading"]');

/** The editor without `openAttachments` waiting for the stored rows, which are not read. */
async function openUnread() {
  const app = await openAttachments(world, 'entry', {
    stored: NAMES.map((name) => ({ name })),
    section: false,
  });
  await openMoreOptions(app.user);
  return app;
}

async function savesAmount(app: Awaited<ReturnType<typeof openUnread>>) {
  const amount = within(editorDialog()).getByLabelText('Amount');
  await app.user.clear(amount);
  await app.user.type(amount, '46');
  await save(app.user);
  await waitFor(async () => {
    expect((await app.read()).entries).toContain('e1 posted 4600 outflow default 2026-12-05 -');
  }, SLOW);
  expect((await app.read()).links).toEqual([
    'e1 receipt.pdf',
    'e1 warranty.pdf',
    'other other.pdf',
  ]);
}

const editorGone = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
  }, SLOW);

describe('Attachments, the stored list', () => {
  it('shows a skeleton and a shut Add while it is read, and Save works', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => {
      release = done;
    });
    read.mockImplementation(async (...args) => {
      await held;
      if (!realRead) throw new Error('no real read (test)');
      return realRead(...args);
    });
    const app = await openUnread();

    await waitFor(() => {
      expect(skeleton()).not.toBeNull();
      expect(addButton()).toBeDisabled();
    }, SLOW);
    expect(listedOf(NAMES)).not.toContain('receipt.pdf');
    expect(screen.queryByText(FAILED)).toBeNull();
    await savesAmount(app);
    // The Entry is stored; the editor closes once the read answers.
    release();
    await editorGone();
  });

  it('shows an error with Retry, never an empty list, and Save works', async () => {
    read.mockRejectedValue(new Error('the read failed (test)'));
    const app = await openUnread();

    await waitFor(() => {
      expect(within(section()).getByText(FAILED)).toBeVisible();
    }, SLOW);
    expect(within(section()).getByRole('button', { name: 'Retry' })).toBeEnabled();
    expect(within(section()).queryAllByRole('list')).toEqual([]);
    await savesAmount(app);
    await editorGone();
  });

  it('lists the names after Retry', async () => {
    read.mockRejectedValue(new Error('the read failed (test)'));
    const app = await openUnread();
    const retry = await waitFor(
      () => within(section()).getByRole('button', { name: 'Retry' }),
      SLOW,
    );

    readAgain();
    await app.user.click(retry);

    await waitFor(() => {
      expect(listedOf(NAMES)).toEqual(NAMES);
    }, SLOW);
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(skeleton()).toBeNull();
  });
});
