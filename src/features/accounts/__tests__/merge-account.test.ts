import { type Account, type AccountId, type CurrencyCode } from '@/domain';
import { mergeConfirmTitle, mergePickerTitle } from '@/shared/lib/merge-texts';
import { describe, expect, it } from 'vitest';

import {
  buildMergeTargets,
  mergeConfirmBody,
  mergeConfirmTransferText,
  mergePickerEmptyText,
} from '../model/merge-account';

function makeAccount(
  id: string,
  name: string,
  options: {
    currency?: string;
    isClosed?: boolean;
    isDefault?: boolean;
    last4?: string | null;
  } = {},
): Account {
  return {
    id: id as AccountId,
    name,
    type: 'checking',
    last4: options.last4 ?? null,
    currency: (options.currency ?? 'CAD') as CurrencyCode,
    defaultBookId: null,
    colour: null,
    sortOrder: 0,
    isDefault: options.isDefault ?? false,
    isClosed: options.isClosed ?? false,
  };
}

describe('merge-account ViewModel', () => {
  it('filters merge targets to open same-currency Accounts excluding source', () => {
    const source = makeAccount('src', 'Travel', { currency: 'CAD' });
    const cash = makeAccount('cash', 'Cash', { currency: 'CAD', isDefault: true });
    const chequing = makeAccount('cheq', 'Chequing', { currency: 'CAD', last4: '4321' });
    const closedCad = makeAccount('closed', 'Old CAD', { currency: 'CAD', isClosed: true });
    const usd = makeAccount('usd', 'US Card', { currency: 'USD' });

    const summaries = new Map<AccountId, { balance: number }>([
      [cash.id, { balance: 15000 }],
      [chequing.id, { balance: -2500 }],
    ]);

    const targets = buildMergeTargets(source, [source, cash, chequing, closedCad, usd], summaries);

    expect(targets).toEqual([
      { account: cash, lastFour: null, balance: 15000 },
      { account: chequing, lastFour: '•••• 4321', balance: -2500 },
    ]);
  });

  it('formats picker and confirm copy including singular/plural transfer removal count', () => {
    expect(mergePickerTitle('Travel')).toBe('Merge "Travel" into');
    expect(mergePickerEmptyText('CAD' as CurrencyCode)).toBe(
      'No other open CAD accounts to merge into.',
    );
    expect(mergeConfirmTitle('Cash')).toBe('Merge into "Cash"?');
    expect(mergeConfirmBody('Travel', 'Cash')).toBe(
      'Every entry on Travel moves to Cash, and Travel is removed.',
    );
    expect(mergeConfirmTransferText(0, 'Travel', 'Cash')).toBeNull();
    expect(mergeConfirmTransferText(1, 'Travel', 'Cash')).toBe(
      '1 transfer between Travel and Cash will be removed.',
    );
    expect(mergeConfirmTransferText(3, 'Travel', 'Cash')).toBe(
      '3 transfers between Travel and Cash will be removed.',
    );
  });
});
