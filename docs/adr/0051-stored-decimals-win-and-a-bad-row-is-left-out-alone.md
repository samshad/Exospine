# Stored decimals win, and a bad Custom Currency is left out alone

Amounts are stored as whole numbers of a currency's smallest unit, so they read right only with the decimals they were written with (the **Currency Exponent**). One row that clashed made it drop every **Custom Currency**, and 500 in a currency with no decimals then read as 5.00.

Each stored row is now taken by itself. A row with a bad code or bad decimals is left out, and the others stay. Of two rows with one code, the first wins: a hand-made **Backup** can hold `PTS` and `pts`, and `PTS` sorts first. If a later app version builds in a code a person already made, their row replaces the built-in one, with its stored decimals, name and symbol.

No stored row or amount is changed.

The app waits for this list before it opens, and does not open when the list cannot be read, because it cannot know the decimals. A row that is left out never keeps the app shut.

## Considered Options

- **The built-in currency wins.** Dropped: every amount already stored in that code would change its value on screen and in an export.
- **Refuse the whole list, as before.** Dropped: one row spoils the currencies that are fine.
- **Rewrite or delete the bad row.** Dropped: a mend does not change what a person saved.

## Consequences

- A person with a clashing code sees their own currency under it, not the built-in one.
- The name and symbol of a Custom Currency whose code is now built in cannot be edited, because the form refuses the code as already taken.
- Both spellings of a code are locked by the money in that code, so neither can change its decimals or be deleted while it is used.
