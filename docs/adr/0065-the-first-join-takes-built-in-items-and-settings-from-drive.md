# When a Device first joins, the data in Drive wins for the built-in items and the settings

Status: accepted (#33, built in #956).

Every new browser has to pick a **Main Currency** before anything else opens. That makes **Home**, the **Default Account** ("Cash") and the **Starter Categories** with the same fixed ids on every **Device**, most of them with newer times than the ones already in Drive. Under "the newer edit wins", a new laptop set to USD would turn the phone's CAD "Cash" into USD. So at the first join only, Drive wins for the Main Currency, the synced settings, Home, "Cash" and the Starter Categories. After that, the newer edit wins as everywhere else. A **Starter Category** or setting that was deleted here before the join comes back when Drive has it, and its **Delete Marker** is dropped, so that a setup screen cannot delete it on the other Devices.

The other way round, a Starter Category that was deleted in Drive stays deleted when nothing on this Device uses it and nobody changed it here: a new Device must not bring it back. When something here uses it, such as an Entry or a Budget, it stays, and comes back on the other Devices too. When it is unused but was changed here, the newer of the change and the deletion wins. One that Drive never had is left out when it is unused and unchanged here (ADR 0073).

If this Device's "Cash" holds **Entries** in another currency than the one in Drive, it is kept as a separate **Account**, "Cash (USD)" (the one already in Drive, when that is open and in the same currency), and its Entries stay with it, as do the Loans, **Budgets**, Saved Reports and copies in **Recently Deleted** that name it. No amount changes.

## Considered Options

- **Newer wins from the start.** Dropped: a setup screen filled in a minute ago would overwrite years of choices, and could change the currency of an Account that holds money.
- **Ask about each difference.** Dropped: the person has only just opened the app and cannot judge the list.
- **Give the built-in items a random id on each Device.** Dropped: every new Device would add another "Cash" and another set of Categories.
