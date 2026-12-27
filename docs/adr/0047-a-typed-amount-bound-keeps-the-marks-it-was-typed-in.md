# A typed amount bound keeps the marks it was typed in

A **Saved Report** stores its Minimum and Maximum as the text the person typed. The number format in Settings can change later, and the same text then reads as another amount: "50,00" is 50.00 under `1.234,56` and 5,000 under `1,234.56`. We store:

- Beside a typed bound, the marks it was typed in (`typedMarks` in the report's filter). When it is read, its text is rewritten in the marks of today, with the same digits and decimals. A text that never read as an amount does not start to read.
- Once, at the first change of the number format, the marks until then (the synced setting `olderTypedMarks`), in the same save as the change. Bounds stored before this decision have no marks of their own and are read with these. A later change leaves them alone.

A newly typed bound is always in the marks of today, as on the screen, so it only gets those marks added and is never read with the older ones. Reading and adding are two functions for that reason.

The typed tax rate of a report follows the same way and shares the marks, with a rule of its own (`taxRateTextInMarks`): a rate has no thousands marks, so only its decimal mark changes.

A Restore brings the number format and the older marks of the file. The unsaved report stays on the **Device**, so its bound gets the Device's marks in the same save. The **Backup** format does not change.

Example: someone saves "Over 50,00" under `1.234,56`, then picks `1,234.56`. The report shows "Over 50.00" and lists the same Entries, and it does not count as edited.

## Considered Options

- **Rewrite all stored texts when the format changes.** Dropped: it changes saved data in many rows at once. It also misses texts that no database save can reach: the filter an open tab holds, and a report that still waits to be saved. Those would change their amount.
- **Store the bound as an amount in Minor Units.** Dropped: a report can hold several currencies with different decimals, and a half-typed text would be lost.
- **Read older bounds in the format of today.** Dropped: that is the fault this decision ends.
