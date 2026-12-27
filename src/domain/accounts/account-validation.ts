import { err, ok, type Result } from '../result';
import type { BookId } from '../books/book';
import type { AccountType } from './account';
import { isOpaqueArgb } from './account-colours';

export interface AccountDraft {
  readonly name: string;
  readonly type: AccountType;
  readonly last4: string | null;
  readonly currency: string;
  readonly colour: number | null;
  readonly defaultBookId: BookId | null;
}

export type AccountProblem = 'name-required' | 'last4-invalid' | 'colour-invalid';

export type AccountDraftInput = Omit<AccountDraft, 'type'> & { readonly type?: AccountType };

const FOUR_DIGITS = /^\d{4}$/;

/**
 * The last 4 digits as text from a file or an older import holds them: a spreadsheet drops the
 * zeros in front, so 42 is 0042. A lone 0, or anything else that is not 4 digits, is none.
 */
export function readLast4(text: string | null): string | null {
  if (text === null || text === '' || text === '0') return null;
  const padded = text.padStart(4, '0');
  return FOUR_DIGITS.test(padded) ? padded : null;
}

/** Trims the name, stores empty last 4 as null, upper-cases the currency, type defaults to Other. */
export function validateAccount(draft: AccountDraftInput): Result<AccountDraft, AccountProblem[]> {
  const name = draft.name.trim();
  const last4 = draft.last4 === null || draft.last4 === '' ? null : draft.last4;
  const problems: AccountProblem[] = [];
  if (name === '') problems.push('name-required');
  if (last4 !== null && !FOUR_DIGITS.test(last4)) problems.push('last4-invalid');
  if (draft.colour !== null && !isOpaqueArgb(draft.colour)) problems.push('colour-invalid');
  if (problems.length > 0) return err(problems);
  return ok({
    name,
    type: draft.type ?? 'other',
    last4,
    currency: draft.currency.toUpperCase(),
    colour: draft.colour,
    defaultBookId: draft.defaultBookId,
  });
}
