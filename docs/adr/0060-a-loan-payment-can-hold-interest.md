# A Loan Payment can hold interest

Status: accepted (#744). Amends [ADR 0036](0036-no-account-loan-payments-carry-the-counted-category.md), under which a payment on a Loan that went into an Account never has a Category. Extends 02 §4.8.5, §4.8.7 and §4.8.11.

Most loans charge interest or fees. The app took every payment as paying back the Loan, so it refused the last payments of a real loan, and the interest counted nowhere.

## Decision

- **A payment of a Loan that moved through an Account may name a part of its amount as interest or fees** (`entries.loan_interest_amount`). The Account moves by the full amount, so it matches the bank line. The rest lowers what is left.
- **Only the interest part counts** as Income (Lent) or Expense (Borrowed), under the Loan's interest Category (`loans.interest_category_id`), which the row stores as its own Category. With no interest the row has no Category.
- **The person types it.** The app never works out interest from a rate.
- **Installments may have a fixed amount to pay each time** (`loans.installment_payment_amount`). The interest of a waiting Installment is that amount minus its even share of the Loan. It is never below zero.
- **In a Business Book** the interest part counts in the return with zero tax, as in ADR 0032, and makes the row a Covered Entry.
- **No-account Loans do not change:** their whole payment already counts (ADR 0036).
- **No saved row is rewritten.** The three columns are nullable (migration `0333-loan-interest`).

Example: $10,000 borrowed into Checking, 12 payments of $880. Checking ends $560 lower, the Loan is Settled, and Expense shows $560 of interest.

## Considered Options

- **Two Entries per payment.** Dropped: one bank line would become two.
- **One total to repay on the Loan.** Dropped: wrong when the Loan is paid off early.
- **An interest formula.** Dropped: lenders and countries differ, and the bank's figure is the true one.
