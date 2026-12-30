/** When Drive refuses: what is said, and that the Entry arrives once it looks again (#884, §6). */
import { expect } from '@playwright/test';

import {
  checkNow,
  connect,
  expectInDrive,
  expectUpToDate,
  setUp,
  test,
} from './drive/drive-helpers';
import type { PlannedFault } from './drive/drive-store';
import { addExpense } from './helpers';
import { newEmail } from './sign-in-helpers';

const PASSING: [string, PlannedFault[]][] = [
  ['429', [{ op: 'list', status: 429 }]],
  ['503', [{ op: 'list', status: 503 }]],
  ['a 403 of quota per time', [{ op: 'list', status: 403, reason: 'userRateLimitExceeded' }]],
  ['one 401, then a fresh token', [{ op: 'list', status: 401 }]],
  ['404 on the update of its own file', [{ op: 'update', status: 404 }]],
];

for (const [name, faults] of PASSING) {
  test(`${name}: the Entry still reaches Drive`, async ({ world }) => {
    const { page } = await world.device();
    await setUp(page);
    await connect(page, newEmail());
    await expectUpToDate(page);
    for (const fault of faults) world.drive.failNext(fault);
    await page.goto('/overview');
    await addExpense(page, { amount: '42.50', title: 'Waiting Lunch' });
    // Drive sends no new event: the connection coming back makes the Device look again.
    await expect(async () => {
      await checkNow(page);
      await expectInDrive(world.drive, 'Waiting Lunch', 3000);
    }).toPass({ timeout: 25_000 });
    await expectUpToDate(page);
    expect(world.drive.named('v1-device-')).toHaveLength(1);
  });
}

test('a full Drive is said, and the upload goes on', async ({ world }) => {
  const { page } = await world.device();
  await setUp(page);
  await connect(page, newEmail());
  await expectUpToDate(page);
  for (let i = 0; i < 20; i += 1) {
    world.drive.failNext({ op: 'update', status: 403, reason: 'storageQuotaExceeded' });
  }
  await page.goto('/overview');
  await addExpense(page, { amount: '42.50', title: 'Full Lunch' });
  await page.goto('/settings/data-backup');
  await expect(
    page.getByText('Google Drive is full. Free some space, and the upload goes on by itself.'),
  ).toBeVisible({ timeout: 20_000 });
  world.drive.clearFaults();
  await checkNow(page);
  await expectInDrive(world.drive, 'Full Lunch');
});

/** The app uploads this way only over 5 MB, so the fake's own answers are tried here. */
test('the fake Drive speaks the resumable upload', async ({ world }) => {
  const { page } = await world.device();
  await page.goto('/');
  const text = await page.evaluate(async () => {
    const headers = { authorization: 'Bearer ya29.e2e-x', 'content-type': 'application/json' };
    const start = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'big.json', parents: ['appDataFolder'] }),
      },
    );
    const next = start.headers.get('location') ?? '';
    const put = await fetch(next, { method: 'PUT', headers, body: '{"big":true}' });
    const { id } = (await put.json()) as { id: string };
    const url = `https://www.googleapis.com/drive/v3/files/${id}`;
    const read = await (await fetch(`${url}?alt=media`, { headers })).text();
    await fetch(url, { method: 'DELETE', headers });
    return read;
  });
  expect(text).toBe('{"big":true}');
  expect(world.drive.names()).toEqual([]);
});
