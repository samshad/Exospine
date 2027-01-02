/** Small steps for the tests of Attachments on Entries of every kind, beside the shared setup. */
import { screen, waitFor, within } from '@testing-library/react';

import {
  type AttachmentScreen,
  openMoreOptions,
  progressOf,
  queryRow,
  section,
} from './attachment-screen';
import { SLOW } from './sync-screen';

export const closed = (accountId: string) => ({
  sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?',
  params: [accountId],
});

/** The rows of the list; none when the section lists nothing. */
export const listed = () => within(section()).queryAllByRole('listitem');

/** Waits until the picked file is in Drive and its row shows no progress any more. */
export const uploaded = (app: AttachmentScreen, name: string) =>
  waitFor(() => {
    if (!app.drive.files().some((file) => file.name === name)) throw new Error(`${name}: not up`);
    if (!queryRow(name) || progressOf(name)) throw new Error(`${name}: still going up`);
  }, SLOW);

const moreButton = () => screen.getByRole('button', { name: /More options/ });

/** Shuts More options and gives every text of the editor that speaks of attachments. */
export async function shutSummary(app: AttachmentScreen) {
  if (moreButton().getAttribute('aria-expanded') === 'true') await app.user.click(moreButton());
  await waitFor(() => {
    if (moreButton().getAttribute('aria-expanded') !== 'false') throw new Error('still open');
  }, SLOW);
  const dialog = moreButton().closest<HTMLElement>('[role="dialog"]');
  if (!dialog) throw new Error('More options is in no dialog (test)');
  return within(dialog)
    .queryAllByText(/attachment/i)
    .map((element) => element.textContent);
}

export const reopenMore = (app: AttachmentScreen) => openMoreOptions(app.user);
