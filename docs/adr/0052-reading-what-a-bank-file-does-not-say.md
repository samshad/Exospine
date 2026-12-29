# Reading what a bank file does not say

A bank file often leaves out what its reader is meant to know. When it does, we ask the person, and we do not guess in silence. This goes beyond 02 section 5.5.

**Which way the money went.** With one amount column and no Direction column, the mapping step shows "Amounts without a minus sign are", with "Money in" and "Money out". "Money in" is preselected only when more amounts have a minus than not, because a card statement can list many purchases without a sign and one refund with a minus. Zero, blank and unreadable amounts do not count. Else, or when the words of a "Type" column are left unused, nothing is preselected and the step waits. "Money out" turns both signs, so a card file with `Purchase 5.00` and `Payment -20.00` is right.

**"CR", "DR" and "kr".** A `CR` or `DR` after an amount says money in or money out. The answer above never turns such an amount, and the question is left out when every amount has one, zero and blank ones aside. An unreadable amount keeps the question, because it may be in a Custom Currency, which is known only in the Import Check. A minus, brackets or a plus that says the opposite refuses the row, and so does a Direction, debit or credit column that does. `kr` is read like a bare `$`: the currency in use must be SEK, NOK, DKK or ISK.

**"Type".** A column named "Type" is left out as a Direction column when none of its words is a direction, or when only some are and the signs of the `DEBIT` and `CREDIT` rows, all of them readable, already tell the two sides apart.

**A blank Direction cell.** With a Direction column, a blank cell beside an amount without a minus, CR or DR does not say which way the money went, so the row is skipped and listed. A minus still says money out, and a zero is saved. 02 section 5.5 rule 5 says "else the sign"; that holds for Exospine's own files. A Direction column that is blank in every row is not preselected, so the step asks instead.

**Which row is the header.** Only the first 30 rows are read closely. No header stands below a transaction. A row above the header with a date and an amount is a title, not a transaction, only when its date stands in another column than the dates below the header: `Saldo;01.03.2026;95,00` above `Datum;Betrag;Text` is such a balance line, as long as fewer such rows stand above than transactions below (as many will do with known names, or when the transactions fill more cells). A row with a cell that is mostly digits, such as `32.13.2026;20.00-`, is data and no header unless it has known names, because a file taken to have no header lists every row. Known date and amount names come first, else the lowest text row above the first transaction that fills at least as many cells, else the fullest one. Full rows of data end that search, so pending rows between a first and a second header stay listed, and so do the rows above a wide text row at the end of a file.

**No header row.** A file that starts with its transactions keeps row 1 as data, and its columns are named by number and first value, such as "Column 1 (12/25/2026)".

**Two-digit years.** A named month says which number is the day, so `25-Dec-26` is read with any Date Format; with a year-first format chosen, `26-Dec-25` is read year first. Numbers only, such as `25/12/26`, are read only when a Date Format is chosen, in its order, and dots only with a day-first one. 00 to 68 is 20YY and 69 to 99 is 19YY, so a file reads the same on any day.

Example: a card statement lists `Grocer 45.00` and `Fuel 60.00`. Before, both were saved as money in, with new Income Categories. Now the step asks, and "Money out" saves two Expenses.

## Considered Options

- **Guess from the file.** Dropped: a file without a minus looks the same whether it lists spending or deposits.
- **Always leave "Type" out when a word is no direction.** Dropped: with `DEBIT 5.00`, `CREDIT 20.00` and `FEE 2.00`, one answer would save a row the wrong way. A skipped row is listed and seen.

## Consequences

- A card file without signs takes one more press, and so does an account with more deposits than payments.
- Exospine's own files never see the choice and read as before.
