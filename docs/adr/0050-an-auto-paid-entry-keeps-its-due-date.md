# An auto-paid Entry keeps its Due Date

02 §2.17 sets "Mark as paid on original day" to off, so under 02 §4.10.7 **Auto-pay** dates a payment on the day the app was opened. We turn it on by default, for every schedule kind **Auto-pay** pays. The bank takes a subscription, the rent or a loan payment on its own day, whether or not the app is open.

Example: a 15.00 subscription is due on the 28th, and the app is opened on 3 December after ten weeks away. The three charges are dated 28 September, 28 October and 28 November, as on the bank statement. Before, December showed 45.00 and the other months nothing.

The switch stays, and a choice someone already stored is kept. Entries already paid keep their dates. "Pay all due" and "Pay Subscriptions" still use today, because a person pressed the button.

## Considered Options

- **Only for Subscriptions.** Dropped: rent and loan payments leave the bank on their day too, and it would need a second switch.
- **The Due Date only for periods already passed.** Dropped: a charge due on the 1st and seen on the 3rd would still have the wrong day.
- **Keep it off.** Dropped: monthly totals, **Budgets** and statement matching are wrong for anyone who does not open the app every day.

## Consequences

- An **Auto-pay** payment can land in a past month, and in a filed **Tax Period**. It still never asks (ADR 0046).
- With the switch on, an Installment due before its **Loan**'s Start date is not auto-paid. It stays overdue for the person to pay.
