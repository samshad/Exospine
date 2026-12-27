# Account Year counts back from the first count

A person adds Chequing with 1,000.00, then imports 100.00, 200.00 and 50.00 spent in October, November and December and keeps the balance. Summing every Entry by date starts Chequing at zero, so October closed at -100.00 and December jumped to 1,000.00. The right closings are 1,250.00, 1,050.00 and 1,000.00: the Account held 1,350.00 before October (#702).

## Decision

- **All Posted Balance Corrections of the first counted day are the balance the Account opened with.** Their signed sum is there from the start and is no movement of its month. The first counted day is the earliest one, today or earlier, that has such a correction.
- **A correction on a later day stays a movement of its month.**
- **The whole day counts, not the first row:** a starting balance and the correction that keeps it are both dated that day, and a correction has no time of day to order them by (ADR 0053).
- **It is a calculation on Account Year only.** No Entry is saved or changed, and no balance elsewhere moves. From the first count on, every closing is what it was.

## Known limits

- When an import misses something, the months before the count are off by that amount. Today's balance stays right.
- Where older money was kept on a second count, the months before that count stay off by it (ADR 0053).
- An Account with only a starting balance shows it for the earlier months too.
