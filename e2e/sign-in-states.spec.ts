/** Refusing, Back, offline and offline sign-out (#859). */
import { expect, type Page } from '@playwright/test';

import { expectUpToDate } from './drive/drive-helpers';
import { finishFirstRun } from './helpers';
import { goOffline } from './offline';
import {
  account,
  answerGoogle,
  APP,
  button,
  type Choice,
  endGrant,
  expectExpired,
  expectNoControls,
  expectNoMessage,
  expectSignedOut,
  newEmail,
  openDataBackup,
  sessionCookie,
  signIn,
  signOut,
  test,
  toasts,
  workerReady,
} from './sign-in-helpers';

test.use({ baseURL: APP });

async function start(page: Page) {
  await page.goto('/');
  await finishFirstRun(page, 'USD');
  await workerReady(page);
}

/** Signs in and stands on Data & Backup. */
async function signedIn(page: Page): Promise<string> {
  const email = newEmail();
  await start(page);
  await signIn(page, email);
  await expect(toasts(page)).toHaveText([`Signed in as ${email}.`]);
  await page.goto('/settings');
  await openDataBackup(page);
  await expect(page.getByText('Signed in', { exact: true })).toBeVisible();
  return email;
}

const REFUSALS: [Choice, string][] = [
  ['Refuse', 'Google sign-in was cancelled.'],
  [
    'Allow without one Drive permission',
    'Exospine needs both Google Drive permissions to sync. Sign in again and tick both.',
  ],
];

for (const [choice, message] of REFUSALS) {
  test(`"${choice}" at Google says why and keeps no session`, async ({ page, context }) => {
    await start(page);
    await signIn(page, newEmail(), choice);
    await expect(toasts(page)).toHaveText([message]);
    await expect(page).toHaveURL(`${APP}/overview`);
    expect(await sessionCookie(context)).toBeUndefined();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expectNoMessage(page);
    await page.goto('/settings/data-backup');
    await expectNoControls(page);
    await expectNoMessage(page);
    // Again after that second: the sign-in part loads late, and "not there yet" is not "not there".
    await expectNoControls(page);
  });
}

test('a Device that has not finished the first run gets the message too', async ({ page }) => {
  const email = newEmail();
  await page.goto('/');
  await expect(button(page, 'Get Started')).toBeVisible();
  await signIn(page, email);
  await expect(toasts(page)).toHaveText([`Signed in as ${email}.`]);
  await expect(page).not.toHaveURL(/sign-in/);
});

test('Back on the Google page, while local only', async ({ page, context }) => {
  await start(page);
  await page.goto('/settings/data-backup');
  await expectNoControls(page);
  await page.goto('/auth/start');
  await expect(page.getByRole('heading', { name: 'Fake Google' })).toBeVisible();
  await page.goBack();
  await expectNoControls(page);
  await expect(page).toHaveURL(`${APP}/settings/data-backup`);
  await expectNoMessage(page);
  await expectNoControls(page);
  expect(await sessionCookie(context)).toBeUndefined();
});

test('Back on the Google page, while signed in and while expired', async ({ page, request }) => {
  const email = await signedIn(page);
  await page.goto('/auth/start');
  await expect(page.getByRole('heading', { name: 'Fake Google' })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Signed in', { exact: true })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await expectNoMessage(page);

  await endGrant(request, email);
  await page.reload();
  await (await expectExpired(page)).again.click();
  await expect(page.getByRole('heading', { name: 'Fake Google' })).toBeVisible();
  await page.goBack();
  await expectExpired(page);
  await expect(page.getByText(email)).toBeVisible();
  await expectNoMessage(page);
  await expect(page).not.toHaveURL(/sign-in/);
  expect((await account(request, email)).grants).toBe(1);
});

test('offline the app reloads and keeps the account, and recovers', async ({ page }) => {
  const email = await signedIn(page);
  const offline = await goOffline(page);
  await page.reload();
  await expect(page.getByText('Signed in, but offline', { exact: true })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByText('Google Drive Offline', { exact: true })).toBeVisible();
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  expect(offline.tried).toEqual([]);
  await offline.end();
  await expect(page.getByText('Signed in', { exact: true })).toBeVisible();
  await expect(page.getByText('Google Drive Offline')).toBeHidden();
});

test('signing out offline counts at once, and reaches Google later', async ({
  page,
  context,
  request,
}) => {
  const email = await signedIn(page);
  // Tied from just before the first upload (plan §9).
  await expectUpToDate(page);
  const offline = await goOffline(page);
  await signOut(page);
  await expectSignedOut(page, email);
  await page.reload();
  await expectSignedOut(page, email);
  expect(await sessionCookie(context)).toBeDefined();
  expect((await account(request, email)).revokes).toBe(0);
  expect(offline.tried).toEqual([]);

  await offline.end();
  await expect.poll(() => sessionCookie(context)).toBeUndefined();
  await expect.poll(async () => (await account(request, email)).revokes).toBe(1);
  await page.reload();
  await expectSignedOut(page, email);
  expect((await account(request, email)).revokes).toBe(1);
});

test('a later sign-in that is refused leaves the account as it was', async ({ page }) => {
  const email = await signedIn(page);
  await signIn(page, email, 'Refuse');
  await expect(toasts(page)).toHaveText(['Google sign-in was cancelled.']);
  await page.goto('/settings');
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  await page.goto(`/auth/start?hint=${encodeURIComponent(email)}`);
  await answerGoogle(page, email, 'Allow without one Drive permission');
  await expect(toasts(page)).toContainText(['Exospine needs both Google Drive permissions']);
  await page.goto('/settings');
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
});
