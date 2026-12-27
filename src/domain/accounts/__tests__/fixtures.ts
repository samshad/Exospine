import { parseCurrencyCode } from '../../money/currency-code';
import type { Account, AccountId } from '../account';

const parsed = parseCurrencyCode('USD');
if (!parsed.ok) throw new Error('fixture');
const usd = parsed.value;

export function makeAccount(over: Partial<Account> = {}): Account {
  return {
    id: 'acc1' as AccountId,
    name: 'Checking',
    type: 'checking',
    last4: null,
    currency: usd,
    defaultBookId: null,
    colour: null,
    sortOrder: 0,
    isDefault: false,
    isClosed: false,
    ...over,
  };
}
