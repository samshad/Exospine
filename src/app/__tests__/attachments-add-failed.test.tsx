/** #36 stories 8, 15; plan §9: an upload that fails before Save. */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  editorDialog,
  endAttachments,
  findRow,
  openAttachments,
  pick,
  progressOf,
  queryRow,
  removeOf,
  save,
  tryAgainOf,
} from './helpers/attachment-screen';
import { storedNames } from './helpers/attachment-t3';
import { SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

const FAULTS = [
  { fault: 'full', reason: 'Google Drive is full.' },
  { fault: 'busy', reason: 'Google Drive is busy. Try again soon.' },
  { fault: 'offline', reason: "Google Drive can't be reached." },
] as const;

async function pickFailing(fault: (typeof FAULTS)[number]['fault'], reason: string) {
  const app = await openAttachments(world, 'entry');
  app.drive.failNext('upload', fault);
  await pick(app.user, 'File', { name: 'till.png' });
  const row = await findRow('till.png');
  await within(row).findByText(reason, {}, SLOW);
  return app;
}

describe('Attachments, an upload that fails before Save', () => {
  it.each(FAULTS)('says "$reason" and goes up on Try again', async ({ fault, reason }) => {
    const app = await pickFailing(fault, reason);
    expect(removeOf('till.png')).not.toBeNull();
    expect(app.drive.files()).toEqual([]);

    const again = tryAgainOf('till.png');
    if (!again) throw new Error('no button "Try again" (test)');
    await app.user.click(again);

    await waitFor(() => {
      expect(app.drive.files().map((file) => file.name)).toEqual(['till.png']);
      expect(progressOf('till.png')).toBeNull();
      expect(tryAgainOf('till.png')).toBeNull();
    }, SLOW);
    expect(screen.queryByText(reason)).toBeNull();
    await save(app.user);
    await waitFor(async () => {
      expect(await storedNames(app.device, 'e1')).toEqual(['till.png']);
    }, SLOW);
  });

  it('is taken off without a question, and the Entry saves without it', async () => {
    const app = await pickFailing('full', 'Google Drive is full.');

    const remove = removeOf('till.png');
    if (!remove) throw new Error('no button "Remove till.png" (test)');
    await app.user.click(remove);

    await waitFor(() => {
      expect(queryRow('till.png')).toBeNull();
    });
    expect(screen.queryByRole('dialog', { name: 'Remove attachment?' })).toBeNull();
    const amount = within(editorDialog()).getByLabelText('Amount');
    await app.user.clear(amount);
    await app.user.type(amount, '46');
    await save(app.user);

    await waitFor(async () => {
      expect((await app.read()).entries).toContain('e1 posted 4600 outflow default 2026-12-05 -');
    }, SLOW);
    expect((await app.read()).links).toEqual(['other other.pdf']);
    expect(app.drive.files()).toEqual([]);
  });
});
