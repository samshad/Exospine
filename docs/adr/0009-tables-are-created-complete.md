# Tables are created complete

The stored format becomes version 1 at the MVP release, and from then on a column can never be renamed, retyped or reused (02 §5.7). So the spec that first creates a table gives it every field 02 §2 lists for that entity, even when the screens for some fields come in a later spec. For example the `entries` table gets its schedule, tax and link columns in M2.1, long before M3 and M4 use them.

## Considered Options

- **Add columns as each feature arrives.** Dropped: it is legal (additions are allowed), but it spreads one entity over many migrations owned by different teams, and any first guess at a name or type would be frozen at the MVP release.
