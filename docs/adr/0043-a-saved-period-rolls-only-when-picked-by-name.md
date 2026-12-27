# A saved period rolls only when picked by name

The **Custom Report** offers named periods (Today, This week, This month, Last month, This quarter, Last quarter, This year, Last year, Year to date, This cycle, All time), a Custom date range, and arrows that step by the period's length. The SRS does not say what a **Saved Report** stores. We store:

- A period picked by its name as a **Rolling Period**: it moves with the calendar. "Last quarter" saved in October shows July to September; opened in January it shows October to December.
- A Custom range as fixed dates.
- A period reached with the arrows as a fixed period of that length, labelled by what it is ("Q2 2026", "November 2026"), never "Last quarter". To make it roll again, the user picks the name again.

The Save and Rename dialog says which kind is being saved, in one plain line: "Period: This quarter. Moves with the calendar." or "Period: Q2 2026. Stays fixed." A rolling period also carries a small "moves with the calendar" hint in the period selector. Dates use the user's date-format setting.

Example: an accountant steps back to Q2 2026 and saves "Q2 2026 Business expenses" for the filed return; it still shows Q2 2026 next year. Someone who wants "last quarter, every quarter" picks "Last quarter" and saves.

## Considered Options

- **Store the arrow offset ("2 quarters ago") so it rolls.** Dropped: a period the person looked at would drift away from what they saved.
- **Ask in the dialog every time.** Dropped: a question on every save for a choice the period already makes plain.
- **Store everything as fixed dates.** Dropped: "Groceries this month" would be stuck on the month it was saved.
