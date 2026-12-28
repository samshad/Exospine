import { describe, expect, it } from 'vitest';
import { validateLoanRow, type LoanRowContext, type LoanStartMode, type MinorUnits } from '../..';
import { account, category, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { loanEntry, m } from './loan-fixtures';

const acc = account();
const ctx: LoanRowContext = {
  accounts: [acc],
  categories: [category('counted', { kind: 'income' })],
  books: [],
  stored: null,
  loanStartMode: 'none',
};
const problems = (over: Parameters<typeof loanEntry>[0], loanStartMode: LoanStartMode = 'none') => {
  const result = validateLoanRow(loanEntry(over), { ...ctx, loanStartMode });
  return result.ok ? [] : result.error;
};
const withAccount = { accountId: acc.id } as const;
const counted = { categoryId: category('counted').id } as const;

describe('validateLoanRow (stories 96, 97, 99; plan §3 rule 13)', () => {
  it('a payment on an account Loan has no Category, whichever Account pays', () => {
    expect(problems(withAccount, 'account')).toEqual([]);
    expect(problems({}, 'account')).toEqual([]);
    expect(problems({ ...withAccount, ...counted }, 'account')).toEqual(['category-not-allowed']);
    expect(problems(counted, 'account')).toEqual(['category-not-allowed']);
  });

  it('a payment on a No-account Loan has the counted Category, whichever Account pays', () => {
    expect(problems(counted)).toEqual([]);
    expect(problems({ ...withAccount, ...counted })).toEqual([]);
    expect(problems({})).toEqual(['category-required']);
    expect(problems(withAccount)).toEqual(['category-required']);
    expect(problems({ categoryId: category('gone').id })).toEqual(['category-missing']);
  });

  it('a Subcategory is never allowed', () => {
    expect(problems({ ...withAccount, subcategoryId: category('sub').id }, 'account')).toEqual([
      'category-not-allowed',
    ]);
  });

  it('a Principal row has no Category, and its Account may be missing or must be real', () => {
    expect(problems({ kind: 'loan-principal' })).toEqual([]);
    expect(problems({ kind: 'loan-principal', ...counted })).toEqual(['category-not-allowed']);
    expect(
      problems({ kind: 'loan-principal', accountId: account({ id: 'x' as never }).id }),
    ).toEqual(['account-missing']);
  });

  it('a Forgiveness has no Account and a Category only when counted', () => {
    expect(problems({ kind: 'loan-forgiveness' })).toEqual([]);
    expect(problems({ kind: 'loan-forgiveness', ...counted })).toEqual([]);
    expect(problems({ kind: 'loan-forgiveness', ...withAccount })).toEqual(['account-not-allowed']);
  });

  it('carries no Goal or Budget link, and passes the shared field checks', () => {
    expect(problems({ ...withAccount, goalId: 'g1' }, 'account')).toEqual(['link-not-allowed']);
    expect(problems({ ...withAccount, title: 'x'.repeat(501) }, 'account')).toEqual([
      'title-too-long',
    ]);
  });

  it('refuses a row that is not a Loan row', () => {
    const result = validateLoanRow(standardEntry(), ctx);
    expect(result).toEqual({ ok: false, error: ['not-loan-row'] });
  });
});

describe('validateLoanRow: a payment with interest (stories 27, 57)', () => {
  const fees = category('fees');
  const gone = category('gone-fees', { isArchived: true });
  const parent = category('fees', { id: fees.id });
  const child = category('late-fees', { parentId: fees.id });
  const paid = { ...withAccount, amount: m(88000), loanInterestAmount: m(4667) };
  const judge = (over: Parameters<typeof loanEntry>[0], rest: Partial<LoanRowContext> = {}) => {
    const result = validateLoanRow(loanEntry({ ...paid, ...over }), {
      ...ctx,
      categories: [parent, child, gone],
      loanStartMode: 'account',
      interestCategoryId: fees.id,
      ...rest,
    });
    return result.ok ? [] : result.error;
  };

  it('takes a Category, and a Subcategory of it', () => {
    expect(judge({ categoryId: fees.id })).toEqual([]);
    expect(judge({ categoryId: fees.id, subcategoryId: child.id })).toEqual([]);
  });

  it('refuses a Category with no interest', () => {
    expect(judge({ categoryId: fees.id, loanInterestAmount: null })).toEqual([
      'category-not-allowed',
    ]);
  });

  it('refuses interest with no Category', () => {
    expect(judge({})).toEqual(['category-required']);
  });

  it('refuses interest that is not from 1 to the amount', () => {
    for (const interest of [0, -1, 88001, 1.5]) {
      const over = { categoryId: fees.id, loanInterestAmount: interest as MinorUnits };
      expect(judge(over)).toEqual(['interest-invalid']);
    }
    expect(judge({ categoryId: fees.id, loanInterestAmount: m(88000) })).toEqual([]);
  });

  it('refuses interest on a row that is no payment on an Account Loan', () => {
    const bare = { loanStartMode: 'none' } as const;
    expect(judge({ categoryId: fees.id }, bare)).toEqual(['interest-invalid']);
    expect(judge({ kind: 'loan-principal' })).toEqual(['interest-invalid']);
    expect(judge({ kind: 'loan-forgiveness', accountId: null })).toEqual(['interest-invalid']);
  });

  it("passes the Loan's own Category when archived, and no other archived one", () => {
    const own = { interestCategoryId: gone.id };
    expect(judge({ categoryId: gone.id }, own)).toEqual([]);
    expect(judge({ categoryId: gone.id })).toEqual(['category-archived']);
    expect(judge({ categoryId: gone.id }, { interestCategoryId: null })).toEqual([
      'category-archived',
    ]);
  });
});
