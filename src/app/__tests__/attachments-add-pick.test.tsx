/** #36 stories 3, 4; plan §8 F1 "A row" and "Photo": a picked file, before and after Save. */
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  addButton,
  endAttachments,
  fileButton,
  fileOf,
  findRow,
  openAttachments,
  openMoreOptions,
  pick,
  progressOf,
  queryRow,
  removeOf,
  save,
  tryAgainOf,
} from './helpers/attachment-screen';
import { fileField, listedOf, storedNames } from './helpers/attachment-t3';
import { SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

const share = (bar: HTMLElement) =>
  Number(bar.getAttribute('aria-valuenow')) / Number(bar.getAttribute('aria-valuemax'));

describe('Attachments, picking files', () => {
  it('shows the name and the progress the Drive reports at once, then a finished row', async () => {
    const app = await openAttachments(world, 'entry');
    const release = app.drive.hold('upload');

    await pick(app.user, 'File', { name: 'till.png', size: 1000 });

    await findRow('till.png');
    expect(progressOf('till.png')).not.toBeNull();
    await waitFor(() => {
      expect(app.drive.calls).toContain('upload');
    }, SLOW);
    for (const [sent, part] of [
      [250, 0.25],
      [750, 0.75],
    ] as const) {
      act(() => {
        app.drive.reportProgress(sent);
      });
      await waitFor(() => {
        const bar = progressOf('till.png');
        expect(bar && share(bar)).toBe(part);
      });
    }

    release();
    await waitFor(() => {
      expect(progressOf('till.png')).toBeNull();
    }, SLOW);
    expect(removeOf('till.png')).not.toBeNull();
    expect(tryAgainOf('till.png')).toBeNull();
    expect(app.drive.files().map((file) => file.name)).toEqual(['till.png']);
    expect((await app.read()).links).toEqual(['other other.pdf']);
  });

  it('lists several images and a PDF in the order of the pick, and stores them so', async () => {
    const names = ['slip.png', 'invoice.pdf', 'back.jpg'];
    const app = await openAttachments(world, 'entry');

    await pick(
      app.user,
      'File',
      { name: 'slip.png' },
      { name: 'invoice.pdf', type: 'application/pdf' },
      { name: 'back.jpg', type: 'image/jpeg' },
    );
    await waitFor(() => {
      expect(app.drive.files()).toHaveLength(3);
      for (const name of names) expect(progressOf(name)).toBeNull();
      expect(listedOf(names)).toEqual(names);
    }, SLOW);
    await save(app.user);

    await waitFor(async () => {
      expect(await storedNames(app.device, 'e1')).toEqual(names);
    }, SLOW);
    await act(() => app.router.navigate('/entries/e1'));
    await openMoreOptions(app.user);
    await waitFor(() => {
      expect(listedOf(names)).toEqual(names);
    }, SLOW);
  });

  it('takes the same file again after it was removed', async () => {
    const app = await openAttachments(world, 'entry');
    const file = fileOf({ name: 'till.png' });
    const choose = async () => {
      const add = addButton();
      if (add) await app.user.click(add);
      const button = fileButton();
      if (!button) throw new Error('no button "File" (test)');
      await app.user.click(button);
      await app.user.upload(fileField('File'), [file]);
    };
    await waitFor(() => {
      expect(addButton()).toBeEnabled();
    }, SLOW);

    await choose();
    await findRow('till.png');
    const remove = removeOf('till.png');
    if (!remove) throw new Error('no button "Remove till.png" (test)');
    await app.user.click(remove);
    await waitFor(() => {
      expect(queryRow('till.png')).toBeNull();
    });
    expect(screen.queryByRole('dialog', { name: 'Remove attachment?' })).toBeNull();
    await choose();

    const row = await findRow('till.png');
    await waitFor(() => {
      expect(within(row).queryByRole('progressbar')).toBeNull();
    }, SLOW);
    await save(app.user);
    await waitFor(async () => {
      expect(await storedNames(app.device, 'e1')).toEqual(['till.png']);
    }, SLOW);
  });
});
