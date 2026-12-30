/** The whole sign-in path (#859) at three widths, with a fake Google. */
import { expect, type Page } from '@playwright/test';

import { expectUpToDate } from './drive/drive-helpers';
import { finishFirstRun } from './helpers';
import * as layout from './sign-in-layout';
import {
  account,
  APP,
  button,
  endGrant,
  expectExpired,
  expectNoMessage,
  expectSignedOut,
  newEmail,
  openDataBackup,
  sessionCookie,
  signIn,
  signOut,
  test,
  toasts,
} from './sign-in-helpers';

test.use({ baseURL: APP });

const SIZES = [
  { name: 'desktop', viewport: { width: 1280, height: 720 } },
  { name: '360 px', viewport: { width: 360, height: 740 } },
  { name: '320 px', viewport: { width: 320, height: 640 } },
];
const DAY = 24 * 60 * 60;

const manageLink = (page: Page) => page.getByRole('link', { name: 'Manage Google Sync' });

async function expectSignedInPage(page: Page, email: string) {
  await expect(page.getByText('Signed in', { exact: true })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
}

for (const { name, viewport } of SIZES) {
  const narrow = viewport.width <= 360;

  test.describe(name, () => {
    test.use({ viewport });

    test('sign in, reload, expire, sign in again and sign out', async ({
      page,
      context,
      request,
    }) => {
      const email = newEmail();
      await page.goto('/');
      await finishFirstRun(page, 'USD');

      await signIn(page, email);
      await expect(toasts(page)).toHaveText([`Signed in as ${email}.`]);
      await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
      await expect(page).toHaveURL(`${APP}/overview`);

      // Start-up is over once the refresh has answered: no second message by then.
      const refreshed = page.waitForResponse(`${APP}/auth/refresh`);
      await page.reload();
      await refreshed;
      await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
      await expectNoMessage(page);
      await page.goto('/settings');
      await expectSignedInPage(page, `Signed in as ${email}`);
      await expectNoMessage(page);
      if (narrow) {
        await layout.expectNoSidewaysScroll(page);
        await layout.expectTapHeight(manageLink(page));
      }

      await openDataBackup(page);
      await expectSignedInPage(page, email);
      await page.reload();
      await expectSignedInPage(page, email);
      await expectNoMessage(page);
      if (narrow) {
        await layout.expectNoSidewaysScroll(page);
        await layout.expectTapHeight(button(page, 'Logout'));
      }

      // The cookie is out of the reach of page script, and the token is kept nowhere.
      const cookie = await sessionCookie(context);
      expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Strict' });
      expect(Math.abs((cookie?.expires ?? 0) - Date.now() / 1000 - 400 * DAY)).toBeLessThan(DAY);
      expect(await page.evaluate('document.cookie')).not.toContain('exospine');
      const stored = await page.evaluate<string>(
        'JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])',
      );
      const { accessTokens } = await account(request, email);
      expect(accessTokens.length).toBeGreaterThan(0);
      for (const token of accessTokens) expect(stored).not.toContain(token);

      // Expired.
      await endGrant(request, email);
      await page.reload();
      const { notice, again } = await expectExpired(page);
      await expect(page.getByText(email)).toBeVisible();
      if (narrow) {
        await layout.expectNoSidewaysScroll(page);
        await layout.expectTapHeight(button(page, 'Logout'), again, notice);
      }
      if (viewport.width === 320) {
        await layout.expectStackedFullWidth(button(page, 'Logout'), again);
        // Plan §11 "All boxes": buttons stack at full width at 320 px.
        await layout.expectStackedFullWidth(notice);
      }
      await again.click();
      await page.getByLabel('Account').fill(email);
      await button(page, 'Allow').click();
      await expect(toasts(page)).toHaveText([`Signed in as ${email}.`]);
      await expect(page).toHaveURL(`${APP}/overview`);
      expect((await account(request, email)).grants).toBe(2);

      // Sign out.
      await page.goto('/settings');
      await openDataBackup(page);
      await expectSignedInPage(page, email);
      // Tied from just before the first upload (plan §9).
      await expectUpToDate(page);
      await button(page, 'Logout').click();
      const box = page.getByRole('dialog', { name: 'Sign out of Google?' });
      await expect(box).toContainText(
        'Your data stays on this device. Your other devices may need to sign in again.',
      );
      const boxButtons = ['Cancel', 'Clear This Device', 'Sign out'].map((b) => button(box, b));
      if (narrow) await layout.expectTapHeight(...boxButtons);
      if (viewport.width === 320) await layout.expectStackedFullWidth(...boxButtons);
      await button(box, 'Cancel').click();
      expect((await account(request, email)).revokes).toBe(0);
      await signOut(page);
      await expectSignedOut(page, email);
      await expect.poll(() => sessionCookie(context)).toBeUndefined();
      await expect.poll(async () => (await account(request, email)).revokes).toBe(1);
      await page.reload();
      await expectSignedOut(page, email);
      expect((await account(request, email)).revokes).toBe(1);
    });
  });
}
