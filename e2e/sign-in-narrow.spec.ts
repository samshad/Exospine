/** The longest things the sign-in shows, on the narrowest phone (#859). */
import { expect } from '@playwright/test';

import { finishFirstRun } from './helpers';
import { goOffline } from './offline';
import { expectNoSidewaysScroll, expectWholeText } from './sign-in-layout';
import {
  APP,
  newEmail,
  openDataBackup,
  signIn,
  test,
  toasts,
  workerReady,
} from './sign-in-helpers';

test.use({ baseURL: APP, viewport: { width: 320, height: 640 } });

test('a 254-character email and the offline badge are whole', async ({ page }) => {
  const unique = newEmail().split('@')[0] ?? '';
  const domain = '@example.test';
  const email = `${unique}${'x'.repeat(254 - unique.length - domain.length)}${domain}`;
  expect(email).toHaveLength(254);
  await page.goto('/');
  await finishFirstRun(page, 'USD');
  await workerReady(page);

  await signIn(page, email);
  const toast = toasts(page).filter({ hasText: `Signed in as ${email}.` });
  await expectWholeText(toast, true);
  await expectNoSidewaysScroll(page);

  await page.goto('/settings');
  await expectWholeText(page.getByText(`Signed in as ${email}`));
  await expectNoSidewaysScroll(page);
  await openDataBackup(page);
  await expectWholeText(page.getByText(email));
  await expectNoSidewaysScroll(page);

  await goOffline(page);
  await page.goto('/settings');
  await expectWholeText(page.getByText('Google Drive Offline', { exact: true }));
  await expectNoSidewaysScroll(page);
});

test('the message about the two permissions is whole', async ({ page }) => {
  await page.goto('/');
  await finishFirstRun(page, 'USD');
  await signIn(page, newEmail(), 'Allow without one Drive permission');
  const toast = toasts(page).filter({ hasText: 'Sign in again and tick both.' });
  await expectWholeText(toast, true);
  await expectNoSidewaysScroll(page);
});
