# A report average rounds half away from zero

02 §4.1.3 lists the only places where money is rounded (tax, percentage shares, budget percentage limits, installment splitting, Monthly equivalent). The Category report's rolling average ("avg <amount>/mo", 03 §2.6.4) divides a sum by a number of months, so it needs a rounding place that list does not have. We add one: **a report average rounds half away from zero to the currency's Minor Unit**, like the other named places. It is computed once in `domain/reports` from the exact sum in Minor Units; the screen and the CSV show the same rounded figure. The percent change against the average uses the existing "percentage shares" rule.

The divisor is the look-back months (3, 6, 12 or 24) that fall on or after the month of the first Posted Standard Entry of the report's kind (Spending or Income), in the report's Book scope and currency, at most the look-back. Zero such months shows "No prior average". Example: a user who started in January, looking at April with "1 yr": Groceries 300 + 280 + 320 = 900 over 3 months gives avg 300/mo, not 900 / 12 = 75.

## Considered Options

- **Divide by the full look-back always.** Dropped: every new user and every fresh import sees averages far too low, and "Most above average" flags everything.
- **Divide by the months where that Category had Entries.** Dropped: an annual insurance bill would then average its full amount every month.
- **Banker's rounding (half to even).** Dropped: no other money rounding in the app uses it.
