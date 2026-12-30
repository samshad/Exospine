# The next occurrence of a repeating Entry, and the payment of an Installment, get an id worked out from the row they come from

Status: accepted (#33).

Paying or skipping a **Scheduled Entry** of a **Series** makes the one after it. Until now that new row had a random id. With **Sync**, two **Devices** can each auto-pay the same subscription before they meet: the payment merges into one row, but two rows are left for next month, and both get paid. So the id of the next occurrence, and for a **Transfer** the ids of both halves and of their group, is worked out from the row it follows. Both Devices then make the same row, and it merges like any other. This holds on every path that makes a next occurrence. Entries already saved keep their ids.

The payment of a waiting **Installment** is a new row too, so two Devices that both auto-pay one Installment would pay the **Loan** twice. Its id is worked out from the Installment, on every path that pays one.

What **Auto-pay** writes, the paid row and the next one, is stamped 1 ms after the row it started from, not with the present time. Both halves of a Transfer get one stamp, 1 ms after the newer half. So a change or deletion that a person made on another Device is newer, and wins over an Auto-pay run on a Device that was offline. A Pay or Skip that a person presses keeps the present time.

When a change or deletion from another Device beats an Auto-payment that this Device has not uploaded yet, what that run made goes too, with **Delete Markers**, as long as nobody touched it: the next bills, or the payment of the Installment. A next bill that a person changed before Auto-pay paid it stays, with all bills after it. Example: you delete the waiting Netflix bill on the phone, and an offline laptop auto-pays it. After the merge the payment and next month's bill are both gone.

## Considered Options

- **Look for twins after a merge and remove one.** Dropped: it deletes saved data on a guess. Two equal subscriptions can be real.
- **Leave it, and let the person delete the extra one.** Dropped: Auto-pay may pay both before anyone looks.
- **Stamp Auto-pay with the present time, like any other write.** Dropped: a laptop that comes back online would undo a price change, or bring back a deleted subscription.
- **Remove the next bill whenever the bill before it is beaten.** Dropped: someone who deletes an old, paid bill must keep the next one. So the rule stops once the payment was uploaded.

## Consequences

- An id can now be used again: pay, Undo, then pay again makes the same id that the Undo marked as deleted. The same holds for the payment of an Installment. The rule "an id is not used twice" no longer holds for these rows, so a write that makes one has to be newer than the **Delete Marker** instead.
- If a person edited the waiting row on another Device meanwhile, that edit beats the automatic payment. The row waits again, and Auto-pay pays it on its next run.
- If an Installment still waits after a merge although its payment is stored, the payment stays and the Installment goes. Without its payment it stays: a marker that a merge made never removes it alone.
- Two payments of one Installment have the same id, so the id does not prove which write landed. The payment is proved by the Delete Marker that its own write gave the Installment.
- Undo compares with the stamps that were really written, not with the time of the press.
- It must ship before any Device syncs. Next occurrences made earlier on two Devices keep different ids.
