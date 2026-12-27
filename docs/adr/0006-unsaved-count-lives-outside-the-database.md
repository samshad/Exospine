# The Unsaved Count is kept outside the database and always shown

02 §5.2.4 keeps only the count of unsaved changes across a reload, not the changes. Because the database may be the thing that failed, the count is stored in browser local storage instead of SQLite. While it is above zero the app shows a banner on every page (not only the Sync page) and warns before the tab is closed. After a reload the banner says "N changes from last time could not be saved" and has a Dismiss button that clears the stored count, so it does not come back.

## Considered Options

- **Store the count in SQLite.** Dropped: it could not be written in exactly the case it exists for.
- **Show the notice only on the Sync page (02 §5.3.16).** Dropped: a local-only user would never see that money records were lost.
