import { expect, type Locator, type Page } from '@playwright/test';

/** Get Started, the Main Currency and Confirm, on a page that shows the first run. */
export async function finishFirstRun(page: Page, currency: string): Promise<void> {
  await page.getByRole('button', { name: 'Get Started' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your Main Currency' })).toBeVisible();
  // A press on the row, as a person does: the radio itself is visually hidden.
  await page
    .getByRole('group', { name: 'Currencies' })
    .getByText(currency, { exact: true })
    .click();
  await expect(page.getByRole('radio', { name: new RegExp(currency) })).toBeChecked();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
}

/** The sign the app puts before a negative amount: a minus sign and a word joiner. */
export const MINUS = '\u2212\u2060';

/** Opens a Workspace by its link, without loading the app again. */
export async function openWorkspace(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name }).click();
  // The page before stays on the screen for a moment, and may show the same words.
  await expect(page.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible();
}

/** The balance on an Account's card. */
export async function expectBalance(page: Page, account: string, balance: string): Promise<void> {
  await openWorkspace(page, 'Accounts');
  const card = page.getByRole('listitem').filter({
    has: page.getByRole('heading', { name: account, exact: true }),
  });
  await expect(card).toContainText(balance);
}

interface NewExpense {
  amount: string;
  title?: string;
  note?: string;
  /** Saves with a finger's tap, for a phone. */
  tap?: boolean;
  /** Looks at the filled form before the Save press. */
  beforeSave?: (dialog: Locator) => Promise<void>;
}

/** Saves a new Groceries Expense from the Entries page. */
export async function addExpense(
  page: Page,
  { amount, title, note, tap, beforeSave }: NewExpense,
): Promise<void> {
  await openWorkspace(page, 'Entries');
  await page.getByRole('link', { name: 'New Entry' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New entry' });
  await dialog.getByLabel('Amount').fill(amount);
  if (title !== undefined) await dialog.locator('#entry-title').fill(title);
  if (note !== undefined) {
    await dialog.getByRole('button', { name: 'More options' }).click();
    await dialog.getByLabel('Note (optional)').fill(note);
  }
  await dialog.getByRole('button', { name: 'Groceries' }).click();
  await beforeSave?.(dialog);
  const save = dialog.getByRole('button', { name: 'Save', exact: true });
  await (tap === true ? save.tap() : save.click());
  await expect(dialog).toBeHidden();
}
