# A new person starts with thirty ready-made Categories and their Subcategories

Status: accepted (#967 Part 2, built in #1036). Replaces "twelve flat" of ADR 0010. The rest of ADR 0010 stays: fixed ids, added once when the **Main Currency** is first chosen, never again at startup.

Twelve Categories had no place for pets, a haircut, a gift or a car repair, so people had to make their own before they could record an ordinary day. A new person now gets 30 **Starter Categories** with 242 **Subcategories**. Each has a fixed id, so that two **Devices** join them into one. The twelve first ids stay and keep their meaning; `cat-utilities` is named "Bills and Utilities" for new people only, and a CSV import finds it by either name. They are ordinary Categories: renamed, archived, merged or deleted like any other.

People who already use the app get nothing by themselves. They pick what they want under **Suggested Categories**. There, a Subcategory gets its fixed id only under the ready-made Category; under a Category the person made, it gets a random id, as if made by hand. Business Costs is in the full list on every Device, and is shown by the rule of ADR 0072.

## The First Join

At a **First Join** with Combine, when Drive has any Category, a ready-made one that Drive does not have is left out if nothing on this Device uses it and nobody changed it here. So a new laptop takes over the short list in Drive and does not give the full one to someone who chose the short one. Categories that were used, renamed, restored or added from Suggested Categories stay, and a Subcategory that stays keeps its Category. The Owner confirmed this rule on 2 January 2027 (#1036). What was deleted in Drive follows ADR 0065.

**Not yet so in the code:** a ready-made Category that was deleted here and then restored, and that nothing uses, is left out too, even when the person had renamed it. A Restore gives the row two equal times, and `settleStarters` reads that as "never changed". Nobody can meet this while sign-in is not offered; it must be repaired before it is.

## The Large-deletion Brake differs from SRS 02 §5.3.10 on purpose

The SRS counts every Category. The **Large-deletion Brake** leaves a ready-made Category out of the deletions and of the total when both hold:

- It is exactly as we ship it, on this Device and in every file being merged: name, Kind, place, picture, not archived, never changed. The first form of the twelve counts as shipped too.
- Nothing names it, on any of these Devices or in the result: no **Entry**, **Budget**, **Loan**, **Saved Title**, Saved Report or item in **Recently Deleted**. A Subcategory that is left out itself does not count as a use, nor does the deleted copy of a Category that is left out.

One that was renamed, reordered, added from Suggested Categories, or deleted and restored counts as before. The limits stay: more than 20, or at least 5 that are more than 10%.

Otherwise, tidying away 21 that were never used would stop Sync, and 260 unused rows would weaken the 10% rule for real Entries. Since the total is smaller, real deletions on their own stop Sync sooner, never later: of 50 items with 12 unused ones, 5 real deletions now stop it. Unused Categories deleted together with real items no longer help to reach a limit.

## Considered Options

- **Keep every Category that nobody deleted, at the First Join.** Dropped by the Owner: the short list in Drive would grow to the full one with each new Device.
- **Add the new ones to everyone.** Dropped: nobody asked for it, and it would change lists that people know.
- **Add Business Costs only with the first business Book.** Dropped: two Devices could then differ in which ids they have.
- **A third level, or groups.** Dropped: errors rise with depth.
- **Count every Category in the Brake.** Dropped for the reason above.
