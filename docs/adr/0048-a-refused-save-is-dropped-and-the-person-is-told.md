# A refused save is dropped and the person is told

A write that would leave an **Entry** or **Loan** on a deleted **Account**, or would break a **Transfer**, is checked just before it commits. If it breaks one of these rules, it is rolled back whole and dropped. It can never succeed, so a retry every 30 s would only keep "1 change not saved" on the screen for good.

The person always hears of it, with the reason:

- **At the press:** in the open form, or in a toast.
- **Later,** when a change waited because storage failed and a retry is then refused: a message on every page of the app that stays until it is dismissed, one per refused change. "Not saved: Costco run, $45.00 CAD, Dec 24. Its account no longer exists. Please check it and try again." The message goes by itself once the same change is saved, except a CSV import, a recurring contribution or an auto-pay run: there a later save can be about something else. An Account, Budget or Goal form that sent the save says the same sentence where it said that it waits, while that form is still open, until the next change or Save. A form opened again meanwhile does not say it.
- **While this tab hands over to another:** nobody looks at it any more, so the change is counted as lost and the next start tells of it.

ADR 0024 stays as it is for storage failures: those changes are kept, retried and named by the save banner. This decision changes only its dropped option "Drop a write that fails the same way every time", and only for refused writes.

## What is checked

- "Deleted" needs a **Delete Marker** for the Account. An Account that is merely missing refuses nothing.
- Only what the write itself touches is checked. An old Transfer that is already wrong blocks nothing.
- One half of a Transfer may come back alone from Recently Deleted.
- A **Backup** restore and migrations are not checked. Sync will turn the check off per write, because changes from another **Device** can arrive in any order.

## Consequences

The messages live in memory: a reload ends them. The change itself is not kept, so the person enters it again.

## Considered Options

- **Retry it like a storage failure.** Dropped: it never succeeds, and the banner would never go.
- **Tell a later refusal in a toast.** Dropped: it goes by itself, and the person may be on another page or away from the screen when it comes.
- **Save it on another Account.** Dropped: the app would guess where the money went.
