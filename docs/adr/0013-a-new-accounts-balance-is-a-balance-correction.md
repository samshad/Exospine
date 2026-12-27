# A new Account's starting balance is a Balance Correction

03 §2.4.8 gives the Account editor an "Opening balance" field. 02 §2.2 has no such field, and the glossary avoids the term. When adding an Account, the editor offers an optional "Current balance" with an "as of" date (today by default, never in the future) and a negative toggle for money owed. On save, it writes one Balance Correction with the same maths as Correct balance. Nothing is written when the amount is zero. So the starting money is an ordinary Entry: never Income, visible in the Account's list, and changed the same way as any correction.

## Considered Options

- **An opening-balance field on the Account.** Dropped: every balance, CSV row and Sync rule would need a second source of money besides Entries.
- **A separate "opening balance" Entry kind.** Dropped: it behaves exactly like a Balance Correction, so it would be a second name for one thing.

## Consequences

The field shows only when adding an Account, never when editing. Once a non-zero balance is saved, the Account is in use, so its currency is locked from then on (02 §4.1.9).
