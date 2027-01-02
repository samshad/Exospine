/** #36 stories 12, 13, 14; plan §9: what is refused before anything is uploaded. */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import {
  endAttachments,
  openAttachments,
  pick,
  progressOf,
  queryRow,
  section,
} from './helpers/attachment-screen';
import { SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  endAttachments(world);
});

const FULL = 'An entry can hold 50 attachments.';
const numbered = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, at) => ({
    name: `${prefix}${String(at + 1).padStart(2, '0')}.pdf`,
    type: 'application/pdf',
  }));

describe('Attachments, files that are refused', () => {
  it.each([
    {
      what: 'another kind of file',
      spec: { name: 'notes.txt', type: 'text/plain' },
      text: 'Only images and PDFs can be attached.',
    },
    {
      what: 'one byte over 25 MB',
      spec: { name: 'huge.pdf', type: 'application/pdf', size: 26_214_401 },
      text: 'This file is larger than 25 MB.',
    },
  ])('refuses $what and uploads nothing of it', async ({ spec, text }) => {
    const app = await openAttachments(world, 'entry');

    await pick(app.user, 'File', spec);

    await waitFor(() => {
      expect(within(section()).getByText(text)).toBeVisible();
    }, SLOW);
    expect(queryRow(spec.name)).toBeNull();
    expect(app.drive.calls).toEqual([]);
    // A good file after it goes up, and it alone.
    await pick(app.user, 'File', { name: 'ok.png' });
    await waitFor(() => {
      expect(app.drive.files().map((file) => file.name)).toEqual(['ok.png']);
    }, SLOW);
    expect(app.drive.calls.filter((call) => call === 'upload')).toHaveLength(1);
  });

  it('uploads a file of exactly 25 MB', async () => {
    const app = await openAttachments(world, 'entry');

    await pick(app.user, 'File', {
      name: 'edge.pdf',
      type: 'application/pdf',
      size: 26_214_400,
    });

    await waitFor(() => {
      expect(app.drive.files().map((file) => file.name)).toEqual(['edge.pdf']);
      expect(progressOf('edge.pdf')).toBeNull();
    }, SLOW);
    expect(queryRow('edge.pdf')).not.toBeNull();
    expect(screen.queryByText('This file is larger than 25 MB.')).toBeNull();
  });

  it.each([
    { stored: 48, picked: 5, room: 2 },
    { stored: 49, picked: 2, room: 1 },
  ])(
    'takes the first $room of $picked files beside $stored stored ones',
    async ({ stored, picked, room }) => {
      const app = await openAttachments(world, 'entry', { stored: numbered(stored, 'old') });
      const specs = numbered(picked, 'new');
      const fit = specs.slice(0, room).map((spec) => spec.name);

      await pick(app.user, 'File', ...specs);

      const newInDrive = () =>
        app.drive
          .files()
          .map((file) => file.name)
          .filter((name) => name.startsWith('new'));
      await waitFor(() => {
        expect(newInDrive()).toEqual(fit);
        expect(within(section()).getAllByText(FULL).length).toBeGreaterThan(0);
        for (const name of fit) expect(progressOf(name)).toBeNull();
      }, SLOW);
      expect(within(section()).getAllByRole('listitem')).toHaveLength(50);
      for (const { name } of specs.slice(room)) expect(queryRow(name)).toBeNull();
      expect(app.drive.calls.filter((call) => call === 'upload')).toHaveLength(50);
    },
    60_000,
  );
});
