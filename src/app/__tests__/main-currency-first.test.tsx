import { accountStatement, entrySeed, loanStatement, testAccount, testLoan } from '@/db/testing';
import type { AccountId, CurrencyCode, LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { loanRow } from './helpers/loan-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';
import { purchase, SHOP, taxSeed } from './helpers/tax-entry-seed';

const AUD = 'AUD' as CurrencyCode;
const AUSSIE = 'acc-aud' as AccountId;
const loan = (id: string, currency: string) =>
  testLoan({ id: id as LoanId, name: id, direction: 'lent', currency: currency as CurrencyCode });

/** Main Currency CAD. AUD comes first both A to Z and in the order the Entries were added. */
const SPENT = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: AUSSIE, name: 'Aussie', currency: AUD })),
  ...entrySeed([dec('Beach', '2026-12-02', { accountId: AUSSIE, currency: AUD })]),
  ...entrySeed([dec('Food', '2026-12-03')]),
];
const ONE_DAY = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: AUSSIE, name: 'Aussie', currency: AUD })),
  ...entrySeed([
    dec('Beach', '2026-12-03', { accountId: AUSSIE, currency: AUD }),
    dec('Food', '2026-12-03'),
  ]),
];
const LENT = [
  ...ONBOARDED,
  ...[loan('l-aud', 'AUD'), loan('l-cad', 'CAD')].map(loanStatement),
  ...entrySeed([
    loanRow('p1', 'l-aud' as LoanId, 'loan-principal', 30000, { currency: AUD }),
    loanRow('p2', 'l-cad' as LoanId, 'loan-principal', 50000),
  ]),
];

const TAXED = taxSeed(
  accountStatement(
    testAccount({ id: AUSSIE, name: 'Aussie', currency: AUD, defaultBookId: SHOP.id }),
  ),
  ...entrySeed([purchase('Parts'), purchase('Tools', { accountId: AUSSIE, currency: AUD })]),
);

/** The currency codes in a text, in reading order, each one once. */
const codesIn = (text: string): string[] => [...new Set(text.match(/AUD|CAD/gu) ?? [])];

async function expectMainFirst(texts: () => (string | null)[]) {
  await waitFor(() => {
    expect(codesIn(texts().join(' '))).toHaveLength(2);
  });
  expect(codesIn(texts().join(' '))).toEqual(['CAD', 'AUD']);
}
const regions = () =>
  screen
    .queryAllByRole('region', { name: /^(AUD|CAD)$/u })
    .map((r) => r.getAttribute('aria-label'));

beforeEach(() => {
  startSummaryDay();
});
afterEach(endSummaryDay);

describe('Totals per currency show the Main Currency first (02 §4.1.8)', () => {
  it('on Loans', async () => {
    renderApp({ path: '/plan/loans', seed: LENT });
    await expectMainFirst(() =>
      screen
        .queryAllByText(
          (_, node) => node?.tagName === 'P' && node.textContent.startsWith('You owe'),
        )
        .map((line) => line.textContent),
    );
  });

  it.each([
    ['the Entries summary', '/entries?from=2026-12-01&to=2026-12-31'],
    ['Monthly Ledger', '/reports/monthly-ledger?month=2026-12'],
  ])('on %s', async (_name, path) => {
    renderApp({ path, seed: SPENT });
    const line = await screen.findByRole('group', { name: 'Summary' });
    await expectMainFirst(() => [line.textContent]);
    expect(within(line).getAllByText(/Income/u)).toHaveLength(2);
  });

  it.each([
    ['Summary', '/reports/summary'],
    ['Compare', '/reports/custom?period=rp-this-month&view=compare'],
    ['Trend', '/reports/custom?period=rp-this-month&view=trend'],
  ])('on %s', async (_name, path) => {
    renderApp({ path, seed: SPENT });
    await expectMainFirst(regions);
  });

  it.each([
    ['the Custom Report tiles', '/reports/custom?period=rp-this-month&view=list'],
    ['Breakdown', '/reports/custom?period=rp-this-month&view=breakdown'],
  ])('on %s', async (_name, path) => {
    renderApp({ path, seed: SPENT });
    await expectMainFirst(() =>
      screen.queryAllByRole('heading', { name: /^(AUD|CAD)$/u }).map((h) => h.textContent),
    );
  });

  it('on the Tax Report', async () => {
    renderApp({ path: '/reports/tax?period=2026-Q3&book=all', seed: TAXED });
    await expectMainFirst(regions);
  });

  it.each([
    ['Entries', '/entries?from=2026-12-01&to=2026-12-31'],
    ['the Custom Report list', '/reports/custom?period=rp-this-month&view=list'],
  ])('in the day headings of %s', async (_name, path) => {
    renderApp({ path, seed: ONE_DAY });
    await expectMainFirst(() =>
      screen
        .queryAllByRole('heading', { name: 'Dec 3, 2026' })
        .map((heading) => heading.parentElement?.textContent ?? ''),
    );
  });
});
