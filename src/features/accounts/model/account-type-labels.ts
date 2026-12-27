import type { AccountType } from '@/domain';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Checking',
  savings: 'Savings',
  'credit-card': 'Credit card',
  cash: 'Cash',
  'digital-wallet': 'Digital wallet',
  investment: 'Investment',
  other: 'Other',
};
