/** The five question boxes: how each comes about, what it says, and how a test opens it. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

import type { Device, World } from '../../../db/__tests__/helpers/sync-devices';
import * as state from './sync-notice-states';
import { noticeLine, openApp, type OpenOptions, SLOW } from './sync-screen';

export const CLEAR_EFFECT =
  'Clear This Device removes all data from this device and signs it out. ' +
  'Nothing in Google Drive or on your other devices is removed.';

export interface Box {
  readonly notice: string;
  readonly setUp: (world: World) => Promise<{ b: Device; a?: Device }>;
  /** The notice on the screen. */
  readonly asks: string;
  readonly title: string;
  readonly choices: readonly string[];
  /** What each answer does, as the builders' texts have it. */
  readonly effects: readonly string[];
}

export const JOIN: Box = {
  notice: 'join-choice',
  setUp: state.joinChoice,
  asks: 'This device and your Google Drive both have data. Combine them, or replace what is here?',
  title: 'Combine or replace?',
  choices: ['Combine', 'Replace with my Drive data'],
  effects: [
    'Combine puts both together, here and on your other devices. ' +
      'An item already deleted on another device may be removed here too.',
    'Replace with my Drive data removes the data and synced settings on this device and puts ' +
      'your Google Drive data in their place. A Safety Backup of this device is saved to ' +
      'Google Drive first. Your other devices do not change.',
  ],
};

export const BRAKE: Box = {
  notice: 'brake',
  setUp: state.braked,
  asks: 'Study laptop deleted 21 items. Apply this here too?',
  title: 'Apply these deletions?',
  choices: ['Apply', 'Keep them'],
  effects: [
    'Apply removes these items from this device too. ' +
      'A Safety Backup of this device is saved to Google Drive first.',
    'Keep them leaves the items here and brings them back on your other devices.',
  ],
};

export const WRONG: Box = {
  notice: 'wrong-account',
  setUp: state.wrongAccount,
  asks: 'This device syncs with person@example.com.',
  title: 'Another Google account',
  choices: ['Sign in as that account', 'Clear This Device'],
  effects: [CLEAR_EFFECT],
};

export const ERASED: Box = {
  notice: 'erased',
  setUp: state.erased,
  asks: 'Your Google Drive data was erased on another device. This device still has its data.',
  title: 'Your Drive data was erased',
  choices: ['Start Again', 'Clear This Device'],
  effects: [
    'Start Again uploads the data on this device to Google Drive, combined with what another ' +
      'device has put there since. Devices that sync again get it too.',
    CLEAR_EFFECT,
  ],
};

export const REMOVED: Box = {
  notice: 'removed',
  setUp: state.removed,
  asks: 'This device was removed from Sync. It still has its data.',
  title: 'Removed from Sync',
  choices: ['Start Again', 'Clear This Device'],
  effects: [
    'Start Again combines the data on this device with your Google Drive data, and your other ' +
      'devices get it. If your data was restored from a Backup meanwhile, this device takes the ' +
      'restored data instead, after saving a Safety Backup to Google Drive.',
    CLEAR_EFFECT,
  ],
};

export const BOXES = [JOIN, BRAKE, WRONG, ERASED, REMOVED];

export const boxOf = (box: Box) => screen.queryByRole('dialog', { name: box.title });

/** The notice on screen, with no box yet; then "Answer" opens it. */
export async function openBox(
  world: World,
  box: Box,
  path = '/settings/data-backup',
  options?: OpenOptions,
) {
  const { a, b } = await box.setUp(world);
  const app = await openApp(b, path, options);
  const user = userEvent.setup();
  const line = noticeLine(await screen.findByText(box.asks, {}, SLOW));
  expect(boxOf(box)).not.toBeInTheDocument();
  const answer = within(line).getByRole('button', { name: 'Answer' });
  await user.click(answer);
  const dialog = await screen.findByRole('dialog', { name: box.title }, SLOW);
  const button = (name: string) => within(dialog).getByRole('button', { name });
  await b.quiet();
  return { a, b, app, user, dialog, button, answer };
}

export type OpenBox = Awaited<ReturnType<typeof openBox>>;

/**
 * For `afterEach`, before `cleanup`: a file has one window, and a box unmounted while open leaves
 * it so that the next app's first "Answer" is lost. A browser never unmounts the app alone.
 */
export async function closeBoxes() {
  const user = userEvent.setup();
  if (screen.queryByRole('dialog')) await user.keyboard('{Escape}');
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  }, SLOW);
  // Closing goes back in history, which answers a moment later.
  await new Promise((done) => setTimeout(done, 200));
}
