# Every amount shows its symbol and its currency code

02 §4.1.8 shows Main Currency amounts with a bare symbol. Many currencies share a symbol ("$" is USD, CAD, AUD and more), so a bare "$12.00" can be misread, especially by a user with dollar accounts in two countries. Every displayed amount therefore shows both its symbol and its code, in every currency: "−$12.00 CAD", "−$12.00 USD", "−€5.00 EUR". A currency with no symbol of its own (such as a Custom Currency) shows the code only: "−12.00 XYZ". The Main Currency still changes display only and is still listed first.

## Considered Options

- **Bare symbol for the Main Currency, code for others (the SRS default).** Dropped: "$" means a different currency for each user, and changing the Main Currency silently changes what it means.
- **Code only.** Dropped: the symbol is how people recognise money at a glance.

## Consequences

Amounts are a little wider, which matters on narrow screens; list rows must leave room for the code.
