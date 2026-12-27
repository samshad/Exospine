import type { Account, AccountId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { ledgerOwner } from '../model/ledger-owner';

const CARD = 'card' as AccountId;
const card = { id: CARD, name: 'Card' } as Account;

describe('ledgerOwner', () => {
  it('is the all-Accounts ledger with no id in the address', () => {
    expect(ledgerOwner(undefined, [card])).toEqual({ id: null, account: null });
  });

  it('names the Account the address holds', () => {
    expect(ledgerOwner(CARD, [card])).toEqual({ id: CARD, account: { name: 'Card' } });
  });

  it('reads only that Account while the Accounts still load, and when it is gone', () => {
    expect(ledgerOwner(CARD, undefined)).toEqual({ id: CARD, account: { name: null } });
    expect(ledgerOwner('gone', [card])).toEqual({ id: 'gone', account: { name: null } });
  });

  it('has no Account for an address id that cannot be one', () => {
    expect(ledgerOwner(' x', [card])).toEqual({ id: null, account: { name: null } });
  });
});
