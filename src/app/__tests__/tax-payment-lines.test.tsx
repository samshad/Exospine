// @vitest-environment jsdom
/** What a filed period of the Tax page says is paid, and which buttons it has (#706). */
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId, CurrencyCode } from '@/domain';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startClock } from './helpers/schedule-app';
import { settle } from './helpers/tax-filing-screen';
import {
  drawn,
  figure,
  openPaid,
  paidLinesShown,
  recordButtons,
  settled,
} from './helpers/tax-payment-seed';

beforeEach(startClock);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const PAY = 'Record payment';
const REFUND = 'Record refund';
const USD = 'USD' as CurrencyCode;
const usd = accountStatement(
  testAccount({ id: 'usd' as AccountId, name: 'US Chequing', currency: USD }),
);

describe('A filed period on the Tax page', () => {
  it.each([
    ['owed', 12000, [], [], [PAY]],
    ['to get back', -12000, [], [], [REFUND]],
    ['a net of zero', 0, [], [], []],
    ['paid in part', 12000, [10000], ['Paid $100.00 CAD, $20.00 CAD left'], [PAY]],
    ['paid whole', 12000, [10000, 2000], ['Paid $120.00 CAD'], [PAY]],
    [
      'paid too much',
      12000,
      [13000],
      ['Paid $130.00 CAD, $10.00 CAD more than owed'],
      [PAY, REFUND],
    ],
    [
      'received in part',
      -12000,
      [-10000],
      ['Received $100.00 CAD, $20.00 CAD still to come'],
      [REFUND],
    ],
    ['received whole', -12000, [-12000], ['Received $120.00 CAD'], [REFUND]],
    [
      'received too much',
      -12000,
      [-13000],
      ['Received $130.00 CAD, $10.00 CAD more than expected'],
      [PAY, REFUND],
    ],
    [
      'refunded and paid back the same',
      -12000,
      [-500, 500],
      ['Received $0.00 CAD, $120.00 CAD still to come'],
      [REFUND],
    ],
  ])('%s', async (_name, net, amounts, lines, buttons) => {
    openPaid(
      [figure(net)],
      amounts.map((amount) => settled(amount)),
    );
    await drawn();
    await settle();
    await vi.waitFor(() => {
      expect(paidLinesShown()).toEqual(lines);
      expect(recordButtons()).toEqual(buttons);
    });
  });

  it('has both buttons and a line per currency when currencies go opposite ways', async () => {
    openPaid(
      [figure(12000), figure(-5000, 'USD')],
      [settled(10000), settled(-2000, { accountId: 'usd' as AccountId, currency: USD })],
      [usd],
    );
    await drawn();
    await vi.waitFor(() => {
      expect(paidLinesShown()).toEqual([
        'Paid $100.00 CAD, $20.00 CAD left',
        'Received $20.00 USD, $30.00 USD still to come',
      ]);
    });
    expect(recordButtons()).toEqual([PAY, REFUND]);
  });

  it('says only "Paid" for a currency the filing does not hold', async () => {
    openPaid(
      [figure(12000)],
      [settled(9000, { accountId: 'usd' as AccountId, currency: USD })],
      [usd],
    );
    await drawn();
    await vi.waitFor(() => {
      expect(paidLinesShown()).toEqual(['Paid $90.00 USD']);
    });
    expect(recordButtons()).toEqual([PAY]);
  });

  it('leaves "Paid" of a filed period with a payment and a refund as it was (#700)', async () => {
    openPaid(
      [figure(12000)],
      [settled(12000), settled(-2000), settled(-20000, { taxFilingId: null })],
    );
    await drawn();
    await settle();
    expect(paidLinesShown()).toEqual(['Paid $100.00 CAD, $20.00 CAD left']);
    expect(screen.queryByText(/^Tax payments with no filed period:/)).toBeNull();
  });
});
