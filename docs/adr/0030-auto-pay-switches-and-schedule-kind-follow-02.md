# Auto-pay switches and the schedule kind picker follow 02, not 03

03 §2.7.1 shows one switch, "Auto-mark scheduled entries paid", and 03 §2.3.2 gives the Schedule section a "Mark upcoming" switch with no place to choose Repeating or Subscription. We follow 02 instead: three synced switches, one per schedule kind, with the 02 §2.17 names and defaults (Upcoming off, Repeating off, Subscriptions on), plus "Mark as paid on original day"; and the Schedule section opens with one segmented control, "Schedule": "None", "Upcoming", "Repeating", "Subscription" (the glossary names, 02 §6.12). "Upcoming" replaces the "Mark upcoming" switch and keeps its note "This date is in the future."; Every, Unit, End date and the preview line show for Repeating and Subscription. The section shows on the Entry and the Transfer form.

Why: the only difference between a Repeating Entry and a Subscription is that one is paid by hand and the other by itself (01 F5, 01 "per schedule kind"). One switch would erase that difference, and with no kind picker the user could never make a Subscription at all.

For the same reason the Scheduled page's header button reads "Pay all due", not 03 §2.3.4's "Pay Upcoming" (owner, 16 Dec): it pays every waiting Entry due today or earlier, of every kind, and "Upcoming" is the name of one kind.

## Considered Options

- **One switch, as 03 §2.7.1.** Dropped: it pays rent the user wants to confirm by hand together with the streaming service they want paid silently.
- **A "Once" label for Upcoming.** Dropped by the owner: the kind keeps its glossary name, so the editor, the filters and the docs use one word.
