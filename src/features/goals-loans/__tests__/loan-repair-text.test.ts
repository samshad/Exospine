import { buildFormattingValue, totalAmountText } from '@/components/domain';
import {
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  type Entry,
  type InstallmentSet,
  type SetOption,
  utcMillis,
} from '@/domain';
import { FOUR, installment, planOf } from '@/domain/loans/__tests__/loan-fault-fixtures';
import { day, m } from '@/domain/loans/__tests__/loan-fixtures';
import { moneyText } from '@/test/money-text';
import { expect, it } from 'vitest';

import { loanRepairText, removedText } from '../model/loan-repair-text';

const { findCurrency, settings } = buildFormattingValue(DEFAULT_FORMATTING_SETTINGS, []);
const words = (code: string) => ({
  code: code as CurrencyCode,
  money: (amount: Parameters<typeof totalAmountText>[0]) =>
    totalAmountText(amount, findCurrency(code as CurrencyCode), { settings }),
});
const textOf = (choice: Parameters<typeof loanRepairText>[0], code = 'CAD') =>
  loanRepairText(choice, 4, words(code).money);

const setOf = (rows: readonly Entry[]): InstallmentSet => ({
  createdAt: utcMillis(1),
  rows,
  total: m(rows.reduce((sum, row) => sum + row.amount, 0)),
  fitsInterval: true,
});
const option = (stays: readonly Entry[], goes: readonly Entry[], count?: number): SetOption => ({
  stays: setOf(stays),
  goes: setOf(goes),
  terms: count === undefined ? null : { installmentCount: count, firstDueDate: day('2027-01-10') },
});
const LATER = ['02-15', '03-15', '04-15', '05-15'];
const each = { amount: m(30000) };
const JAN = `4 Installments of ${moneyText('$300.00 CAD')}, Jan 10 to Apr 10, 2027`;
const FEB = `4 Installments of ${moneyText('$300.00 CAD')}, Feb 15 to May 15, 2027`;

it('names both sets of the same plan', () => {
  const same = option(planOf(1, FOUR, each), planOf(2, FOUR, each));
  expect(textOf({ kind: 'one', options: [same] })).toEqual({
    question: null,
    ways: [
      { option: same, label: JAN, lines: [`These stay: ${JAN}`, `These are removed: ${JAN}`] },
    ],
  });
});

it('asks which of two plans is right, with the new count of the one that changes it', () => {
  const older = option(planOf(1, FOUR, each), planOf(2, LATER, each));
  const newer = option(planOf(2, LATER, each), planOf(1, FOUR, each), 6);
  expect(textOf({ kind: 'two', options: [older, newer] })).toEqual({
    question: 'Which Installments are right?',
    ways: [
      { option: older, label: JAN, lines: [] },
      { option: newer, label: FEB, lines: ['The loan will then have 6 payments.'] },
    ],
  });
});

it('says why the other set cannot stay', () => {
  const only = option(planOf(1, FOUR.slice(1), each), planOf(2, LATER, each), 5);
  expect(textOf({ kind: 'only', options: [only] })?.ways[0]?.lines).toEqual([
    `These stay: 3 Installments of ${moneyText('$300.00 CAD')}, Feb 10 to Apr 10, 2027`,
    `These are removed: ${FEB}`,
    `These add up to ${moneyText('$1,200.00 CAD')}, so they can't stay.`,
    'The loan will then have 5 payments.',
  ]);
});

it('says nothing of the count when only the first due date changes', () => {
  const same = option(planOf(1, FOUR), planOf(2, FOUR), 4);
  expect(textOf({ kind: 'one', options: [same] })?.ways[0]?.lines).toHaveLength(2);
});

it('has a form for one Installment', () => {
  const one = option(planOf(1, ['01-10']), planOf(2, ['01-10']), 1);
  const text = `1 Installment of ${moneyText('$250.00 CAD')}, Jan 10, 2027`;
  expect(textOf({ kind: 'only', options: [one] })?.ways[0]?.lines).toEqual([
    `This stays: ${text}`,
    `This is removed: ${text}`,
    `This adds up to ${moneyText('$250.00 CAD')}, so it can't stay.`,
    'The loan will then have 1 payment.',
  ]);
  expect([removedText(1), removedText(4)]).toEqual([
    '1 Installment moved to Recently Deleted.',
    '4 Installments moved to Recently Deleted.',
  ]);
});

it.each([
  [
    'uneven amounts',
    [...planOf(1, FOUR.slice(1)), installment('2027-05-10', 1, { amount: m(45000) })],
    'CAD',
    `4 Installments, ${moneyText('$1,200.00 CAD')} in total, Feb 10 to May 10, 2027`,
  ],
  [
    'two years',
    [installment('2026-12-10', 1), installment('2027-01-10', 1)],
    'CAD',
    `2 Installments of ${moneyText('$250.00 CAD')}, Dec 10, 2026 to Jan 10, 2027`,
  ],
  [
    'one day for all',
    [installment('2027-01-10', 1), installment('2027-01-10', 1)],
    'CAD',
    `2 Installments of ${moneyText('$250.00 CAD')}, Jan 10, 2027`,
  ],
  [
    'a currency without decimals',
    planOf(1, FOUR, { amount: m(30000) }),
    'JPY',
    `4 Installments of ${moneyText('¥30,000 JPY')}, Jan 10 to Apr 10, 2027`,
  ],
])('names a set with %s', (_name, rows, code, label) => {
  const choice = { kind: 'one', options: [option(rows, rows)] } as const;
  expect(textOf(choice, code)?.ways[0]?.label).toBe(label);
});

it('offers nothing when nothing is safe, or when two options read the same', () => {
  const twin = option(planOf(1, FOUR), planOf(2, FOUR));
  expect(textOf({ kind: 'none', options: [] })).toBeNull();
  expect(textOf({ kind: 'two', options: [twin, twin] })).toBeNull();
});
