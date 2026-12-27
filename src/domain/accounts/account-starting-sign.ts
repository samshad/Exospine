import type { AccountType } from './account';

/** A Credit card starts below zero (what is owed); every other type starts at or above it. */
export function startsNegative(type: AccountType): boolean {
  return type === 'credit-card';
}
