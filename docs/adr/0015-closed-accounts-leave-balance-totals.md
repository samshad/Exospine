# Closed Accounts leave balance totals and may close with money left

The SRS does not say whether a Closed Account's balance counts in totals, or whether an Account must be at zero to close. A Closed Account's balance is frozen and shown on its own card, and it is left out of every per-currency balance total (Overview and any "total balance"). Closing is allowed at any balance. When the balance is above zero, or too large to show, the confirm dialog warns: "Balance is [amount]. If that money is gone, correct the balance to zero first — you can't after closing." When the balance is below zero, the dialog says instead, on a credit card: "You still owe [amount] on this account. Keep it open until it is paid off; you can't record payments after closing." On any other Account: "This account is [amount] below zero. If you owe it, keep the account open until it is paid off; if not, correct the balance first. You can't do either after closing." The amount is shown without a minus sign. Real accounts do close with a few cents left. A closed account is history, not money the user has.

## Considered Options

- **Count Closed Accounts in totals.** Dropped: leftover cents on a closed card would sit in "what I have" forever.
- **Require a zero balance to close.** Dropped: it forces a fake correction for money the user may really have written off elsewhere.
