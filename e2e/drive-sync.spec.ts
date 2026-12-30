/** Two Devices and one account (#884, QB3): Entries both ways, then the join question. */
import { expect } from '@playwright/test';

import {
  answerBox,
  checkNow,
  connect,
  entriesInDrive,
  expectEntry,
  expectInDrive,
  expectUpToDate,
  openEntries,
  setUp,
  test,
} from './drive/drive-helpers';
import { addExpense } from './helpers';
import { button, newEmail } from './sign-in-helpers';

test('an Entry goes from one Device to the other, and one comes back', async ({ world }) => {
  const email = newEmail();
  const laptop = await world.device();
  await setUp(laptop.page, 'Laptop Lunch');
  await connect(laptop.page, email);
  await expectInDrive(world.drive, 'Laptop Lunch');

  // A Device with nothing of its own takes the data without a question.
  const phone = await world.device();
  await setUp(phone.page);
  await connect(phone.page, email);
  await openEntries(phone.page);
  await expectEntry(phone.page, 'Laptop Lunch');
  await expect(button(phone.page, 'Answer')).toBeHidden();

  await addExpense(phone.page, { amount: '10.00', title: 'Phone Coffee' });
  await expectInDrive(world.drive, 'Phone Coffee');
  await openEntries(laptop.page);
  await expectEntry(laptop.page, 'Phone Coffee');
  await expectEntry(laptop.page, 'Laptop Lunch');
  await expectUpToDate(laptop.page);
  expect(world.drive.named('v1-device-')).toHaveLength(2);
});

for (const choice of ['Combine', 'Replace with my Drive data']) {
  test(`both have data: ${choice}`, async ({ world }) => {
    const email = newEmail();
    const laptop = await world.device();
    await setUp(laptop.page, 'Laptop Lunch');
    await connect(laptop.page, email);
    await expectInDrive(world.drive, 'Laptop Lunch');

    const phone = await world.device();
    await setUp(phone.page, 'Phone Coffee');
    await connect(phone.page, email);
    const box = await answerBox(phone.page, 'Combine or replace?');
    // Nothing of this Device is sent before the question is answered.
    expect(world.drive.named('v1-device-')).toHaveLength(1);
    await button(box, choice).click();
    await expect(box).toBeHidden({ timeout: 20_000 });

    await openEntries(phone.page);
    await expectEntry(phone.page, 'Laptop Lunch');
    const own = phone.page.getByText('Phone Coffee', { exact: true });
    await openEntries(laptop.page);
    await checkNow(laptop.page);
    if (choice === 'Combine') {
      await expectInDrive(world.drive, 'Phone Coffee');
      await expectEntry(laptop.page, 'Phone Coffee');
      await openEntries(phone.page);
      await expect(own).toBeVisible();
    } else {
      await openEntries(phone.page);
      await expectEntry(phone.page, 'Laptop Lunch');
      await expect(own).toBeHidden();
      // The Safety Backup made first still holds it.
      expect(world.drive.named('v1-backup-safety-').map((file) => file.text)).toEqual([
        expect.stringContaining('Phone Coffee'),
      ]);
      // The replaced data stays out of Drive, in the laptop's file and in the phone's.
      await expectUpToDate(phone.page);
      expect(entriesInDrive(world.drive)).toEqual([
        [['Laptop Lunch', 4250]],
        [['Laptop Lunch', 4250]],
      ]);
    }
  });
}
