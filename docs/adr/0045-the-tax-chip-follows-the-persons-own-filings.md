# The Tax Chip follows the person's own filings

03 §2.2 puts a chip on Overview with the "tax status for the current **Tax Period**", but no source says which period is current for people who file monthly, quarterly or yearly. We work it out from their **Tax Filings** and ask nothing: the **Tax Chip** shows the first period after the latest filing, at the same length.

- The latest filing is the one whose period ends last, not the one filed last. When two end on the same day, such as Q4 and the full year, the shorter one leads.
- A custom range of whole months repeats at its own length. After any other custom range, the chip shows the calendar quarter holding today.
- With no filings yet, it shows the last calendar year if that holds Posted **Business Book** Entries with tax, otherwise the calendar year holding today. Most people who have filed nothing here track their tax by the year, and quarters felt cluttered (#791; until then it was the quarter).
- If the next period has not begun, the chip stays on the one just filed, as "Filed".
- A filing covers one Business Book or all of them. With several Books in view, each active Book works out its own period. Books agree only when both the period and the filed status match. When they differ, the chip names one Book: unfiled before filed, then the period that ends first, then Book order.
- A business Book counts in a period from its first Posted Entry with tax, or from the first day of the first filing that names it, with or without a tax label, whichever is earlier. A filing for all business Books is no sign by itself: it makes each Book in view count only when no Book in view has either by the end of the period. This is judged period by period, over all Books in view. The status on the Tax Report and the period it opens on use this one rule.
- A Book that does not count in its next period steps on, at the same length, to the first period in which it does, never to one that begins after today. With none, it is left out.

Known limit: with one business Book every filing is stored for all of them, so a filing alone does not say whose it is. Today is December 9, all Books are filed for August and September as one period, and A and B never had tax. An Entry with tax for A on November 17 lets B's open October to November go. A keeps it, so the chip still shows that period.

Example: a shop owner who filed September sees October, and still sees October in mid-November if it is not filed. A person with two businesses files the shop's Q3 early, on September 20. The chip then names the consulting Book, which also files by quarter and whose Q3 is not filed.

## Considered Options

- **A setting, "How often do you file?".** Dropped: one more thing to find and set, and the chip is wrong until it is set. The filings already hold the answer.
- **Always the calendar quarter holding today.** Dropped: on October 1 an unfiled Q3 would vanish from Overview, just when it needs filing. The rule for people with no filings yet avoids the same flaw.
- **One period for all Business Books.** Dropped: filing one business would hide that the other is not filed.
