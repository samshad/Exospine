# The Default Account is created when the Main Currency is chosen

02 §4.3 says the Default Account is created on first launch, while 02 §4.1.8 says nothing is saved until the Main Currency is confirmed; both cannot hold. We follow 02 §6.18: the Default Account is created at the moment the Main Currency is confirmed, in that currency, named "Cash". The prompt tells the user this in one line, and the account can be renamed but never closed, deleted or merged away.

## Considered Options

- **Create it on first launch.** Dropped: its currency would have to be guessed before the user has chosen one, and an Account's currency cannot change once it is in use.
