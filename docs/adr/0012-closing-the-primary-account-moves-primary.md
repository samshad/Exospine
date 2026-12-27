# Closing the Primary Account moves Primary to the Default Account

02 §4.3.4 says the Primary Account cannot be closed while it is primary. 03 §2.4.3 says closing it moves Primary to the Default Account. We follow 03. Closing the Primary Account sets Primary on this Device to the Default Account in the same step, and the close's Undo puts Primary back. People close their everyday card when it is replaced. Making them first find a setting to change Primary adds a step that protects nothing. The rule 02 cares about still holds: a Closed Account is never the Primary Account. In the same way, merging the Primary Account away moves Primary to the merge target.

## Considered Options

- **Refuse the close (02 §4.3.4, and the first `account-guards` rule).** Dropped: it blocks a common real-life action with a dead end.

## Consequences

The `primary-account` refusal in the close guard is removed. Primary is a Device Preference, so another Device that synced the close keeps its own Primary. When its Primary is no longer open, it falls back to the Default Account.
