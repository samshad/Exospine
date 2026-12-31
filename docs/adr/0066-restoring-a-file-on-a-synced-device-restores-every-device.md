# Restoring a file on a Device that syncs restores every Device

Status: accepted (#33, built in #956). Changes what "Restore from a file" does today on a Device with an **Account Tie**.

"Restore from a file" (M2.7) replaces the data of one **Device**. With **Sync**, the newer rows of the other Devices would mix back in, and the person would have neither the **Backup** nor what they had before. So on a Device with an Account Tie it is the Restore of 02 §5.4.5: it needs a connection and a working sign-in, saves a **Safety Backup** to Drive first, starts a new **Restore Epoch**, and replaces the data on all Devices. The box says so: "This also replaces the data on your other devices." A Device that was never tied restores as it does today, also offline.

## Considered Options

- **Restore this Device only, and pause its Sync.** Dropped: two Devices with different truths, and no safe way to join them again.
- **Restore, then merge as usual.** Dropped: the result is neither the Backup nor the present data.
- **Block the file restore on such a Device until Drive Backups (M5.4).** Dropped: it takes away a way back that people have today.

## Consequences

- A tied Device cannot restore a file while offline.
- The marker of the new epoch is written last, so a Restore that is cut off leaves a state it can go on from.
