# Entry editor sections: one write, owned fields, named slots

Later specs (Schedule M3.1, Links M3.2 and M3.3, Tax M4.1, Attachments M5.5) each add a section to the Entry editor without editing its shared files. A section owns its form slice, its start from the stored Entry, its dirty check, its validation, its reaction to core edits (`(slice, core before, core after) → slice`; it never writes core fields), its "Save & add another" rule (none means start fresh), and at most one question before Save. At Save it only patches the Entry fields it names, and the editor makes the one write: one transaction, one Save Tracker key, one toast. An edit writes the core columns plus the fields the shown sections name, through the one edit statement in `src/db/repositories`, which takes that column list as input. Each section declares whether it shows on the Entry form, the Transfer form or both (on a Transfer its patch goes on both halves), and which of five slots it sits in, each tied to a row of 03 §2.3.2: `context` (row 2), `afterAmount` (row 3), `details` (rows 11-14), `moreOptions` (row 15) and `beforeFooter` (row 16). Its 03 row sets its order on screen. A section is its own files, one per layer it needs, plus one line in the sections registry, sorted A to Z, append only. Equivalent and Note (Entry form only) are the first sections.

Why one write: a receipt saved half (amount kept, tax lost) is the worst result for someone matching a bank statement, and every local write is one transaction (ARCHITECTURE §7 item 7). Why owned fields: a full-row save would undo a write made while the editor was open, such as auto-pay posting a Scheduled Entry.

## Considered Options

- **A section runs its own write beside the Entry's.** Dropped: two writes per Save break one transaction. Rows outside `entries` (M5.5 attachments) extend this contract in that spec's contract ticket.
- **An after-save step now, for Drive uploads.** Dropped: the upload flow is still open (02 §2.5), and nothing before M5.5 needs it.
- **One slot after Book.** Dropped: context chips, Equivalent, More-options items and the resolution bar could not be placed, so later specs would edit the View again.
- **Order by registration.** Dropped: the order on screen would follow merge order.
- **Questions before Save added by the first spec that needs one.** Dropped: M3.1 ("Move which ones?") and M4.1 ("Change a filed return?") can run in parallel and would both change the save flow. Several questions are asked once the form is valid, in 03 row order; "Go back" on any of them cancels the Save.
- **Sections found by `import.meta.glob`.** Dropped: a hidden, Vite-only mechanism.

## Consequences

After a failed Save, focus goes to the first error on screen in 03 row order, sections included, so an Equivalent error now takes focus ahead of Account (owner confirmed 16 Dec). What a Duplicate keeps stays a domain rule in `duplicateEntry`; a section has no copy step.
