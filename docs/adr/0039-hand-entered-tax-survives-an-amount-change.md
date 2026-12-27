# A hand-entered tax survives an amount change, even with a rate set

02 §4.9.6 says a changed amount recomputes the tax when a rate is set, and keeps a hand-entered tax when there is no rate. It is silent when both exist: the person picked HST 13% and then typed the tax from the receipt. We keep the typed figure and the rate, and show "Check the tax. The amount changed." with "Use calculated" one tap away. If the typed tax is now more than the amount, it is still kept and the form shows an error, so Save waits until the person fixes it. Example: you typed $1.29 from a café receipt, then fix a typo in the amount from $11.30 to $11.03; your $1.29 stays and the note asks you to check it.

## Considered Options

- **Recompute from the rate and drop the typed figure.** Dropped: it loses a number the person typed by hand without telling them.
- **Recompute, with a "Your tax was replaced" note and Undo.** Dropped: more to read and tap on every amount fix, for the same result as "Use calculated".
