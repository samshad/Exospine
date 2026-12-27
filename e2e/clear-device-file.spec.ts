import { type BrowserContext, expect, test } from '@playwright/test';

import { addExpense, finishFirstRun } from './helpers';

const WORDS = ['Qzyvtitle', 'Wxkjnote'] as const;

// The service worker would answer /privacy.html with the app.
test.use({ serviceWorkers: 'block' });

/** How often each word is in the bytes of the origin's files. No app tab may be open. */
async function countInFiles(context: BrowserContext): Promise<number[]> {
  // A page of the same origin that runs none of the app.
  const page = await context.newPage();
  await page.goto('/privacy.html');
  const script = `(async (words) => {
    const counts = words.map(() => 0);
    let files = 0;
    const walk = async (dir) => {
      for await (const handle of dir.values()) {
        if (handle.kind === 'directory') await walk(handle);
        else {
          files += 1;
          const text = new TextDecoder('latin1').decode(await (await handle.getFile()).arrayBuffer());
          words.forEach((word, i) => (counts[i] += text.split(word).length - 1));
        }
      }
    };
    await walk(await navigator.storage.getDirectory());
    return { files, counts };
  })(${JSON.stringify(WORDS)})`;
  let found = { files: 0, counts: [] as number[] };
  // A just closed tab can hold its files for a moment.
  await expect(async () => {
    found = await page.evaluate(script);
  }).toPass();
  await page.close();
  // Zero words means nothing if there was nothing to search.
  expect(found.files).toBeGreaterThan(0);
  return found.counts;
}

test('Clear This Device leaves no typed word in the database files', async ({ page, context }) => {
  await page.goto('/');
  await finishFirstRun(page, 'USD');
  await addExpense(page, { amount: '12.34', title: WORDS[0], note: WORDS[1] });
  await page.close();

  for (const count of await countInFiles(context)) expect(count).toBeGreaterThan(0);

  const again = await context.newPage();
  await again.goto('/settings');
  await again.getByRole('button', { name: 'Clear This Device' }).click();
  await again.getByLabel('Type CLEAR to confirm').fill('CLEAR');
  await again.getByRole('dialog').getByRole('button', { name: 'Clear This Device' }).click();
  // The first-run screen needs an answer from the database, and the database answers in the order
  // it is asked: the VACUUM is asked first, so it is over when this shows.
  await expect(again.getByRole('heading', { name: /Welcome to Exospine/ })).toBeVisible();
  await again.close();

  expect(await countInFiles(context)).toEqual([0, 0]);
});
