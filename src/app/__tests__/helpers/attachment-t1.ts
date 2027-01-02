/** What the section "Attachments" offers for its one stored image, and a session still being read. */
import { waitFor, within } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { renderApp } from './render-app';
import {
  addButton,
  type Editor,
  type Made,
  openMoreOptions,
  openOf,
  previewOf,
  removeOf,
  section,
} from './attachment-screen';
import { SLOW } from './sync-screen';
import userEvent from '@testing-library/user-event';

export const EDITORS: readonly Editor[] = ['entry', 'transfer', 'taxPayment'];

export const IMAGE = 'till.png';
export const STORED = [{ name: IMAGE, mediaType: 'image/png' }];

export const OFFLINE = 'Google Drive is unavailable while offline';
export const SIGN_IN = 'Sign in to Google in Settings to attach files';
export const WRONG_ACCOUNT = 'You are signed in to another Google account.';
export const ERASED = 'Your Google Drive data was erased on another device.';
export const REMOVED = 'This device was removed from Sync.';
export const JOIN_CHOICE = 'Answer the question in Data & Backup first.';
const REASONS = [OFFLINE, SIGN_IN, WRONG_ACCOUNT, ERASED, REMOVED, JOIN_CHOICE];

const reasonsShown = () =>
  REASONS.filter((text) => within(section()).queryAllByText(text, { exact: false }).length > 0);

/** Add, Open, Preview and Remove all usable, and no reason anywhere in the section. */
export async function expectUsable() {
  await waitFor(() => {
    expect(addButton()).toBeEnabled();
    expect(openOf(IMAGE)).toHaveAttribute(
      'href',
      'https://drive.google.com/file/d/drive-at-1/view',
    );
    expect(previewOf(IMAGE)).toBeEnabled();
    expect(removeOf(IMAGE)).toBeEnabled();
    expect(reasonsShown()).toEqual([]);
  }, SLOW);
}

/** Add, Open and Preview shut with `reason` and no other (`null`: no text), Remove enabled. */
export async function expectShut(reason: string | null) {
  await waitFor(() => {
    expect(addButton()).toBeDisabled();
    expect(openOf(IMAGE)).toBeDisabled();
    expect(openOf(IMAGE)).not.toHaveAttribute('href');
    expect(previewOf(IMAGE)).toBeDisabled();
    expect(removeOf(IMAGE)).toBeEnabled();
    expect(reasonsShown()).toEqual(reason === null ? [] : [reason]);
  }, SLOW);
}

/**
 * Opens the editor while the login server has not yet answered. `openAttachments` cannot: it waits
 * for the session. Call `answer` before the end of the test.
 */
export async function openWhileSessionIsRead({ device }: Made, path: string) {
  await device.save('preference:onboardingDone', [
    {
      sql: 'INSERT OR REPLACE INTO device_preferences (key, value) VALUES (?, ?)',
      params: ['onboardingDone', '1'],
    },
  ]);
  const before = device.database;
  const answer = device.login.hold('refresh');
  const restarted = device.restart({ connect: false });
  await vi.waitFor(() => {
    expect(device.database).not.toBe(before);
  });
  const database = device.database;
  renderApp({ path, start: () => Promise.resolve({ kind: 'ready', database }) });
  await openMoreOptions(userEvent.setup());
  return {
    async finish() {
      answer();
      await restarted;
    },
  };
}
