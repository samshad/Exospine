/** What the sign-in tests share: the server with the fake Google on port 4174. */
import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  type BrowserContext,
  errors,
  expect,
  type Locator,
  type Page,
  type Request,
  test as base,
} from '@playwright/test';

import { routeDrive } from './drive/drive-http';
import { DriveStore } from './drive/drive-store';
import { holdOffline } from './offline';

export const APP = 'http://localhost:4174';
export const SESSION = '__Host-exospine-session';

/**
 * A test that fails when anything it loaded was not on this machine. Drive is the fake's, in every
 * context: a request to it passes only when the fake answered.
 */
export const test = base.extend<{ staysHome: undefined }>({
  staysHome: [
    async ({ browser, context }, use) => {
      const drive = new DriveStore();
      const away: Request[] = [];
      const answered = new Set<Request>();
      const watch = async (watched: BrowserContext) => {
        watched.on('request', (request) => {
          const url = new URL(request.url());
          const local = /(^|\.)localhost$/.test(url.hostname);
          if (url.protocol.startsWith('http') && !local) away.push(request);
        });
        await holdOffline(watched);
        await routeDrive(watched, drive, { answered: (request) => answered.add(request) });
      };
      await watch(context);
      // A context that a test makes itself is watched too.
      const make = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const made = await make(options);
        await watch(made);
        return made;
      };
      await use(undefined);
      browser.newContext = make;
      // An answer may still be on its way; what the fake never answers stays in the list.
      await expect
        .poll(() =>
          away.filter((one) => !answered.has(one)).map((one) => new URL(one.url()).hostname),
        )
        .toEqual([]);
    },
    { auto: true },
  ],
});

/** An account that no other test, or earlier run on the same server, has used. */
export const newEmail = () => `ada-${randomUUID().slice(0, 8)}@example.test`;

export interface Account {
  grants: number;
  accessTokens: string[];
  revokes: number;
}

const control = (email: string) =>
  `${APP}/fake-google/control?account=${encodeURIComponent(email)}`;

export async function account(request: APIRequestContext, email: string): Promise<Account> {
  return (await (await request.get(control(email))).json()) as Account;
}

/** From now on a refresh of this account is answered `invalid_grant`. */
export async function endGrant(request: APIRequestContext, email: string): Promise<void> {
  expect((await request.post(control(email))).ok()).toBe(true);
}

export async function sessionCookie(context: BrowserContext) {
  return (await context.cookies()).find((cookie) => cookie.name === SESSION);
}

export type Choice = 'Allow' | 'Refuse' | 'Allow without one Drive permission';

/** On the fake Google's page. */
export async function answerGoogle(page: Page, email: string, choice: Choice = 'Allow') {
  await page.getByLabel('Account').fill(email);
  await page.getByRole('button', { name: choice, exact: true }).click();
}

/** As the Owner will while the controls are hidden: by typing the address. */
export async function signIn(page: Page, email: string, choice: Choice = 'Allow') {
  await page.goto(`/auth/start?hint=${encodeURIComponent(email)}`);
  await answerGoogle(page, email, choice);
}

export const toasts = (page: Page) => page.locator('[data-sonner-toast]');

/**
 * No message at any time in one second. `toHaveCount(0)` is not enough: it waits until a message
 * has closed by itself.
 */
export async function expectNoMessage(page: Page): Promise<void> {
  const shown = toasts(page).first().waitFor({ state: 'visible', timeout: 1000 });
  await expect(shown).rejects.toThrow(errors.TimeoutError);
}

export const button = (page: Page | Locator, name: string) =>
  page.getByRole('button', { name, exact: true });

/** The service worker must be there before a reload without a connection. */
export async function workerReady(page: Page): Promise<void> {
  await page.evaluate('navigator.serviceWorker.ready.then(() => true)');
}

/** From the Settings card to Data & Backup. */
export async function openDataBackup(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Manage Google Sync' }).click();
  await expect(page.getByRole('heading', { name: 'Google Sync', exact: true })).toBeVisible();
}

/** The "Logout" button, its box, and "Sign out". */
export async function signOut(page: Page): Promise<void> {
  await button(page, 'Logout').click();
  const box = page.getByRole('dialog', { name: 'Sign out of Google?' });
  await button(box, 'Sign out').click();
  await expect(box).toBeHidden();
}

/** Local Only, on a Data & Backup page of this build: none of the sign-in controls. */
export async function expectNoControls(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Data & Backup', level: 1 })).toBeVisible();
  await expect(page.getByText('Backup & Restore', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Google Sync', exact: true })).toBeHidden();
  await expect(button(page, 'Logout')).toBeHidden();
  await expect(button(page, 'Sign in with Google')).toBeHidden();
}

/**
 * Expired: "Sign-in expired" and "Sign in with Google" stand twice on purpose, in the pinned notice
 * and in M5.1's state (plan §9 `sign-in-expired`, §11 B6 "pinned notices; sign-in state").
 */
export async function expectExpired(page: Page) {
  const says = page.getByText('Sign-in expired', { exact: true });
  const state = page.getByRole('status').filter({ hasText: /^Sign-in expired$/ });
  const noticeLine = says.and(page.locator(':not([role="status"])')).locator('..');
  const notice = button(noticeLine, 'Sign in with Google');
  const again = button(button(page, 'Logout').locator('..'), 'Sign in with Google');
  await expect(says).toHaveCount(2);
  await expect(button(page, 'Sign in with Google')).toHaveCount(2);
  for (const one of [state, notice, again]) await expect(one).toBeVisible();
  return { notice, again };
}

/**
 * After "Sign out" a tied Device keeps the section (Boss Man, 2026-12-30, #33; SRS 02 §5.1.9, plan
 * §11 B8): "Local only", "Device name" and "Sign in with Google", so the person can sign in again.
 */
export async function expectSignedOut(page: Page, email: string): Promise<void> {
  const section = page
    .locator('div')
    .filter({ has: page.getByRole('heading', { name: 'Google Sync', exact: true }) })
    .filter({ hasNotText: 'Backup & Restore' })
    .first();
  await expect(section.getByText('Local only', { exact: true })).toBeVisible();
  await expect(section.getByLabel('Device name')).toBeVisible();
  await expect(button(section, 'Sign in with Google')).toBeVisible();
  await expect(button(page, 'Sign in with Google')).toHaveCount(1);
  await expect(button(page, 'Logout')).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
}
