# A Tax Filing keeps the figures it was filed with

A **Tax Filing** held its period, date, Book and note, but no amount. After a late correction, what was actually sent could not be seen any more. Each new filing now keeps a copy of its figures, in the column `tax_filings.filed_figures` (migration `0441-tax-filing-figures`). This adds to 02 §2.11.

The column holds a JSON list, one item per currency, in whole minor units: `[{"currency","collected","paid","income","expenses"}]`. Income and expenses are the totals before tax. The net is not kept: it is collected minus paid. Only the Business side counts, so a currency that only Home holds is left out.

`null` means the figures are not known: a filing from before this, or a figure too large to be exact. `[]` means filed with nothing in it. Text that cannot be read, in a row, a **Backup** or a **Recently Deleted** item, reads as `null` and keeps the filing, so "Change a filed return?" is still asked.

It is a copy to read. No total adds it up. A save stores the figures it is handed and never reads them again, a repeated create keeps the first ones, and an edit replaces them only when it is handed new ones. A save can never put `null` in the place of kept figures.

Kept figures lock the decimals and the code of a **Custom Currency**, as money does: 15000 reads as another amount under other decimals.

## Considered options

- **Work the figures out again later.** Dropped: that gives today's figures, not the ones sent.
- **Fill in older filings.** Dropped: it would show a guess as a fact.
- **Put them in the note or a synced setting.** Dropped: the note is the person's own text, and a setting would not follow Unmark, Undo and Restore.

## Older versions and Devices

An app without the migration refuses the database and every newer Backup as made by a newer version (ADR 0008). Under the sync rules (02 §5.3), a Device on a newer schema is not merged by an older one, which asks the person to reload. Rows are merged whole by newer "Updated at" (02 §5.3.5), and 02 §5.7.2 says older versions ignore unknown fields. The sources do not say what becomes of this column when a row written without it is the newer one. Sync is not built yet; it has to decide that before it ships, so that such a row does not wipe kept figures.

The name and shape of the column are final once released (ADR 0009).
