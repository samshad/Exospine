/** Queries and steps for the page "Suggested categories" (R26 to R32, #1000). */
import type { Statement } from '@/db';
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { expect } from 'vitest';

import { memoryStart } from './render-app';

export const PATH = '/settings/categories/suggested';
export const NOTHING_LEFT = 'You already have every suggested category.';

export const PET_SUBS = [
  'Pet food',
  'Vet',
  'Pet medicine',
  'Pet insurance',
  'Grooming',
  'Boarding and sitting',
  'Pet supplies',
];

type Category = ReturnType<typeof testCategory>;

/** One of the person's own Categories, beside the old 12. */
export const own = (id: string, name: string, over: Partial<Category> = {}): Category =>
  testCategory({ id: id as CategoryId, name, sortOrder: 50, ...over });

export const owned = (...categories: Category[]): Statement[] => categorySeed(categories);

export const box = (name: string) => screen.getByRole('checkbox', { name });
export const noBox = (name: string) => screen.queryByRole('checkbox', { name });
export const addButton = () => screen.getByRole('button', { name: /^Add(?: \d.*)?$/ });

/** The button is off, whether the browser's way or the screen reader's. */
export function expectOff(button: HTMLElement) {
  expect(button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true').toBe(
    true,
  );
}

const rowOf = (element: HTMLElement) => element.closest('li') as HTMLElement;

/** The row of a Category the person does not have, once the lists are read. */
export const newRow = async (name: string) => rowOf(await screen.findByRole('checkbox', { name }));

/** The row "In your category <name>", once the lists are read. */
export const ownRow = async (name: string) =>
  rowOf(await screen.findByRole('heading', { name: `In your category ${name}` }));

/** Presses "Show N subcategories" in a row and gives the opened group. */
export async function openSubs(user: UserEvent, row: HTMLElement, name: string) {
  await user.click(within(row).getByRole('button', { name: /^Show \d+ subcategor/ }));
  return within(row).getByRole('group', { name: `Subcategories of ${name}` });
}

export const boxesIn = (group: HTMLElement) =>
  within(group).getAllByRole<HTMLInputElement>('checkbox');

export const labelsOf = (group: HTMLElement) =>
  boxesIn(group).map((input) => input.labels?.[0]?.textContent);

export const tickedIn = (group: HTMLElement) =>
  boxesIn(group)
    .filter((input) => input.checked)
    .map((input) => input.labels?.[0]?.textContent);

export const subBox = (group: HTMLElement, name: string) =>
  within(group).getByRole('checkbox', { name });

/** The links of one Kind on the Categories page, in the order shown. */
export async function listed(kind: 'Expense' | 'Income') {
  const heading = await screen.findByRole('heading', { level: 2, name: kind });
  await screen.findAllByRole('link', { name: 'Groceries' });
  const section = heading.closest('section');
  if (section === null) throw new Error(`no section around the ${kind} heading`);
  return within(section)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

/** One database for every render, as one Device keeps its own across a reload. */
export function device(seed: readonly Statement[]) {
  const base = memoryStart(seed);
  let opened: ReturnType<typeof base> | undefined;
  return () => (opened ??= base());
}

/** 3 ready-made Categories with 14 Subcategories (all of Insurance but "Other insurance"). */
export const ADDED_TAIL = [
  'Personal Care',
  'Haircut and salon',
  'Toiletries',
  'Makeup and skin care',
  'Nails and spa',
  'Laundry and dry cleaning',
  'Clothing',
  'Clothes',
  'Shoes',
  'Work clothes',
  'Jewellery and watches',
  'Bags and accessories',
  'Alterations and repairs',
  'Insurance',
  'Life insurance',
  'Disability or illness insurance',
  'Long-term care insurance',
];
