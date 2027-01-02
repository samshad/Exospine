/** #36 stories 1, 2; plan §8 F1 "Photo": the two file fields and the camera photo. */
import { fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  addButton,
  endAttachments,
  fileOf,
  findRow,
  openAttachments,
  photoButton,
  pick,
  section,
} from './helpers/attachment-screen';
import { fileField, listedOf } from './helpers/attachment-t3';
import { SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  vi.useRealTimers();
  endAttachments(world);
});

const SHOT = { name: 'image.jpg', type: 'image/jpeg' };

/** Only the clock is faked: 29 December 2026 at 14:`minute`. */
async function openAt(minute: number) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 29, 14, minute));
  const app = await openAttachments(world, 'entry');
  await waitFor(() => {
    expect(addButton()).toBeEnabled();
  }, SLOW);
  return app;
}

async function pressAdd(app: Awaited<ReturnType<typeof openAt>>) {
  const add = addButton();
  if (!add) throw new Error('no button "Add attachment" (test)');
  await app.user.click(add);
}

describe('Attachments, Photo and File', () => {
  it('asks for images and the back camera, or for several images and PDFs', async () => {
    const app = await openAt(5);

    await pressAdd(app);

    expect(photoButton()).toHaveTextContent('Photo');
    const photo = fileField('Photo');
    expect(photo).toHaveAttribute('accept', 'image/*');
    expect(photo).toHaveAttribute('capture', 'environment');
    expect(photo.multiple).toBe(false);
    const file = fileField('File');
    expect(file).toHaveAttribute('accept', 'image/*,application/pdf,.heic,.heif');
    expect(file.multiple).toBe(true);
  });

  it('names each photo by the clock and lists the second after the first', async () => {
    const app = await openAt(5);
    const names = ['Photo 2026-12-29 14.05.jpg', 'Photo 2026-12-29 14.06.jpg'];

    await pick(app.user, 'Photo', SHOT);

    await findRow('Photo 2026-12-29 14.05.jpg');
    expect(
      within(section()).getByRole('button', { name: 'Take another photo' }),
    ).toBeInTheDocument();

    vi.setSystemTime(new Date(2026, 11, 29, 14, 6));
    await pick(app.user, 'Photo', SHOT);

    await waitFor(() => {
      expect(listedOf(names)).toEqual(names);
      expect(app.drive.files().map((file) => file.name)).toEqual(names);
    }, SLOW);
  });

  it('keeps the focus on "Take another photo" after a photo', async () => {
    const app = await openAt(5);
    await pressAdd(app);
    const button = photoButton();
    if (!button) throw new Error('no button "Photo" (test)');
    await app.user.click(button);

    // `user.upload` would press the field itself and move the focus there.
    fireEvent.change(fileField('Photo'), { target: { files: [fileOf(SHOT)] } });

    await findRow('Photo 2026-12-29 14.05.jpg');
    await waitFor(() => {
      expect(within(section()).getByRole('button', { name: 'Take another photo' })).toHaveFocus();
    });
  });
});
