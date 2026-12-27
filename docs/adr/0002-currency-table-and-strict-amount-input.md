# Unknown currencies and extra decimals are refused, never guessed

The app ships the full ISO 4217 list with each Currency Exponent. A code that is not on the list and is not a Custom Currency is refused; there is no "assume 2 decimals" fallback. An amount typed with more decimals than its currency has (1500.50 in yen, 12.345 in dollars) is refused with a plain message instead of being rounded, so the saved number always matches the receipt.

## Considered Options

- **Round extra decimals quietly.** Dropped: the stored amount would differ from what the user typed, and rounding is only allowed in the places named in 02 §4.1.3.
- **Fall back to 2 decimals for unknown codes.** Dropped: a wrong exponent corrupts every amount in that currency and cannot be fixed later under the additive-only schema rule.
