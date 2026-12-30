// The functions handed to `evaluate` and `addInitScript` run in the page.
/// <reference lib="dom" />
/** What the Drive Sync tests share: Devices, each its own context, with one fake Drive. */
import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
  test as base,
} from '@playwright/test';

import { addExpense, finishFirstRun, openWorkspace } from '../helpers';
import { APP, button, signIn } from '../sign-in-helpers';
import { routeDrive } from './drive-http';
import { DriveStore } from './drive-store';

export interface Device {
  context: BrowserContext;
  page: Page;
}

export interface World {
  drive: DriveStore;
  device: (options?: BrowserContextOptions) => Promise<Device>;
}

/** Nothing of these may ever be written to the console. */
const SECRETS = /ya29\.|v1-(device|epoch|removed|backup)|@example\.test|refresh:/;

async function newDevice(
  browser: Browser,
  drive: DriveStore,
  faults: string[],
  options: BrowserContextOptions,
): Promise<Device> {
  const context = await browser.newContext({ baseURL: APP, ...options });
  await routeDrive(context, drive);
  context.on('request', (request) => {
    const url = new URL(request.url());
    const local = /(^|\.)localhost$/.test(url.hostname);
    if (url.protocol.startsWith('http') && !local && url.hostname !== 'www.googleapis.com') {
      faults.push(`left the machine: ${url.hostname}`);
    }
  });
  context.on('console', (message) => {
    const text = message.text();
    if (SECRETS.test(text)) faults.push(`secret in console: ${text}`);
    if (/Content Security Policy/i.test(text)) faults.push(`blocked by header: ${text}`);
  });
  context.on('weberror', (error) => faults.push(`page error: ${error.error().message}`));
  await context.exposeBinding('reportBlocked', (_source, what: string) => {
    faults.push(`blocked by header: ${what}`);
  });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const { reportBlocked } = window as unknown as { reportBlocked: (what: string) => void };
      reportBlocked(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  return { context, page: await context.newPage() };
}

export const test = base.extend<{ world: World }>({
  world: async ({ browser }, provide, testInfo) => {
    // Two Devices, two sign-ins and their checks take longer than one page.
    testInfo.setTimeout(90_000);
    const drive = new DriveStore();
    const faults: string[] = [];
    const devices: Device[] = [];
    await provide({
      drive,
      device: async (options = {}) => {
        const device = await newDevice(browser, drive, faults, options);
        devices.push(device);
        return device;
      },
    });
    for (const { context } of devices) await context.close();
    expect(faults).toEqual([]);
  },
});

/** Past the first run, on a Device that never signed in; with Entries when asked. */
export async function setUp(page: Page, ...titles: string[]): Promise<void> {
  await page.goto('/');
  await finishFirstRun(page, 'USD');
  for (const title of titles) await addExpense(page, { amount: '42.50', title });
}

/** Signs in and waits until Overview shows; the upload may still be going on. */
export async function connect(page: Page, email: string): Promise<void> {
  await signIn(page, email);
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
}

export async function expectUpToDate(page: Page): Promise<void> {
  await page.goto('/settings/data-backup');
  await expect(page.getByText(/^Up to date\. Last upload /)).toBeVisible({ timeout: 20_000 });
}

/** The check that a Device makes when its connection comes back. */
export async function checkNow(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
}

/** Waits until Drive holds this text in a Device file. */
export async function expectInDrive(
  drive: DriveStore,
  text: string,
  timeout = 20_000,
): Promise<void> {
  await expect
    .poll(() => drive.named('v1-device-').some((file) => file.text.includes(text)), {
      timeout,
    })
    .toBe(true);
}

/** Title and amount of every Entry in each Device file: what Drive really holds. */
export function entriesInDrive(drive: DriveStore): [string, number][][] {
  return drive.named('v1-device-').map((file) => {
    const { data } = JSON.parse(file.text) as {
      data: { entries: { title: string; amount: number }[] };
    };
    return data.entries.map(({ title, amount }): [string, number] => [title, amount]);
  });
}

export async function expectEntry(page: Page, title: string): Promise<void> {
  await expect(async () => {
    await checkNow(page);
    await expect(page.getByText(title, { exact: true })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
}

export async function openEntries(page: Page): Promise<void> {
  await page.goto('/overview');
  await openWorkspace(page, 'Entries');
}

/** The banner's or the pinned notice's "Answer", and the box it opens. */
export async function answerBox(page: Page, name: string) {
  await button(page, 'Answer').first().click();
  const box = page.getByRole('dialog', { name });
  await expect(box).toBeVisible();
  return box;
}
