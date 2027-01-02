/** What the section "Attachments" offers for its one stored image, and a session still being read. */
import { waitFor, within } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { setDevicePreferenceStatement } from '../../../db/repositories/device-preferences-repository';
import { renderApp } from './render-app';
import {
  addButton,
  type Editor,
  type Made,
  openMoreOptions,
  openOf,
  previewOf,
  removeOf,
  row,
  section,
} from './attachment-screen';
import { SLOW } from './sync-screen';
import userEvent from '@testing-library/user-event';

/** The editors of a stored Entry. */
export type StoredEditor = Exclude<Editor, 'newEntry'>;
export const EDITORS: readonly StoredEditor[] = ['entry', 'transfer', 'taxPayment'];
export const PATHS: Record<StoredEditor, string> = {
  entry: '/entries/e1',
  transfer: '/entries/g1-out',
  taxPayment: '/entries/tax-1',
};

export const IMAGE = 'till.png';
export const STORED = [{ name: IMAGE, mediaType: 'image/png' }];

export const OFFLINE = 'Google Drive is unavailable while offline';
export const SIGN_IN = 'Sign in to Google in Settings to attach files';
export const WRONG_ACCOUNT = 'You are signed in to another Google account.';
export const ERASED = 'Your Google Drive data was erased on another device.';
export const REMOVED = 'This device was removed from Sync.';
export const JOIN_CHOICE = 'Answer the question in Data & Backup first.';
const REASONS = [OFFLINE, SIGN_IN, WRONG_ACCOUNT, ERASED, REMOVED, JOIN_CHOICE];

const textsOf = (text: string) => within(section()).queryAllByText(text, { exact: false });
const reasonsShown = () => REASONS.filter((text) => textsOf(text).length > 0);

const describes = (control: HTMLElement | null, text: string) =>
  ['button', 'link'].some((role) =>
    within(section())
      .queryAllByRole(role, { description: (said) => said.includes(text) })
      .some((found) => found === control),
  );
/** In the image's row: a text there, or what describes both Open and Preview. */
const reasonsInRow = () =>
  REASONS.filter(
    (text) =>
      textsOf(text).some((found) => row(IMAGE).contains(found)) ||
      (describes(openOf(IMAGE), text) && describes(previewOf(IMAGE), text)),
  );
/** For Add: a text of the section outside that row, or what describes Add. */
const reasonsForAdd = () =>
  REASONS.filter(
    (text) =>
      textsOf(text).some((found) => !row(IMAGE).contains(found)) || describes(addButton(), text),
  );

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

/**
 * Add, Open and Preview shut, Remove enabled. `reason` and no other stands for Add and in the row;
 * `null`: no text anywhere in the section.
 */
export async function expectShut(reason: string | null) {
  await waitFor(() => {
    expect(addButton()).toBeDisabled();
    expect(openOf(IMAGE)).toBeDisabled();
    expect(openOf(IMAGE)).not.toHaveAttribute('href');
    expect(previewOf(IMAGE)).toBeDisabled();
    expect(removeOf(IMAGE)).toBeEnabled();
    if (reason === null) {
      expect(reasonsShown()).toEqual([]);
    } else {
      expect(reasonsForAdd()).toEqual([reason]);
      expect(reasonsInRow()).toEqual([reason]);
    }
  }, SLOW);
}

/**
 * Opens the editor while the login server has not yet answered. `openAttachments` cannot: it waits
 * for the session. Call `answer` before the end of the test.
 */
export async function openWhileSessionIsRead({ device }: Made, path: string) {
  await device.save('preference:onboardingDone', [
    setDevicePreferenceStatement('onboardingDone', '1'),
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
