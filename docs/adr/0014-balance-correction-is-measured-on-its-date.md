# A Balance Correction is measured against the balance on its own date

02 §4.3.10 says a Balance Correction records "the difference" without saying from what. The difference is the counted balance minus the Account Balance at the end of the chosen date: Posted Entries dated on or before it. The chosen date is never in the future. An edit follows the same rule. A correction already dated later keeps its date until the person moves it. The dialog labels the compared figure "Balance now" when the date is today and "Balance on [date]" for a past date. People count a wallet or read a statement on a given day. Comparing with the balance on that day keeps later Entries in effect. Comparing with today's balance would wrongly cancel them.

## Considered Options

- **Measure against today's balance, whatever the date.** Dropped: a correction dated 5 Dec would also undo every Entry recorded since 5 Dec.

## Consequences

A Balance Correction never has a schedule: a count made on one day says nothing about the next month. The editor offers none and Save makes no next one. A CSV import refuses a waiting one and imports a paid or skipped one without its schedule. A row stored before this rule, or brought back by a Backup, stays as it is.

A loan principal or loan forgiveness row never has a schedule either: only a loan payment (an Installment) waits for its day. The app never makes a waiting one, so only a Backup brings it in. It stays as it is, and it is never paid, skipped or counted as a cost to come.

An older Entry that moves a counted day afterwards is asked about ([ADR 0053](0053-a-counted-balance-stays-counted.md)).
