# Goal quick deposits are fixed chips that open a prefilled Entry editor

01 §5.6 suggests quick-deposit presets set per Goal. Instead, every Goal card on the Plan page shows the same chips: +10, +50 and +100 in the Goal's currency, plus "Custom". Each chip opens the Entry editor already filled in with the Goal and the amount. The account, the Category and the mode (Entry or Transfer) are copied from that Goal's last Contribution. One tap on Save writes it, with the usual toast. "Add Contribution" on the Goal page copies the same settings but leaves the amount empty. A Goal with no Contributions yet opens the editor in Transfer mode with From and To empty, because saving is usually a Transfer (ADR 0033).

Why: a one-tap save would have to guess the account and Category, and a wrong guess puts money in the wrong place without anyone seeing it. Per-Goal presets add a settings screen for little gain.

## Considered Options

- **Per-Goal presets (01 §5.6 default).** Dropped: extra setup on every Goal, which most people would never change.
- **Save at once on tap.** Dropped: it would save with a guessed account and Category.
