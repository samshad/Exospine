# An Entry Filter's address holds ids, choices and dates, never amounts or words

01 §5.3 asks for real addresses with "no data in the address" but never says what data means, while 03 §1.2 puts a preset Entry Filter in `/entries?filter=`. Addresses land in browser history, which syncs across the user's browsers and shows in autocomplete. So the address may carry record ids (Account, Category, Subcategory), fixed choices (Side, Direction, Entry type, sort, currency code) and dates. It never carries amounts or anything typed (search text, title or note words). Example: `/entries?account=acc_x&from=2026-11-01&to=2026-11-30` is fine; `/entries?q=therapist&min=200` would tell anyone at the laptop that the user sees a therapist.

Search text and amount bounds are kept for the current browser tab only (session storage), so Reload and Back still restore them. Tapping the Entries tab always opens the list clean, apart from the Book switcher; nothing else remembers last-used filters.

## A tab opens at the top

Decided by the Owner on 2026-12-30, built in #957. A tap on a Workspace tab always opens that page at the top. This overrules "scroll position kept per Workspace" (SRS 01 line 50, SRS 03 line 22). Entries keeps its place when an Entry is closed, on Back and on Reload. Example: you scroll to a $45 receipt from March, open it and close it, and the list still stands at March; a tap on Entries starts at the newest again. The place is three numbers under the page's history key, in session storage like the search text, so it stays in this browser tab, holds no ledger data, and Clear This Device removes it.

## The search reads amounts as the app shows them

This adds to the search text rule of SRS 02 (line 376), built in #957. An amount typed or pasted as the app shows it, such as "1 250,50 $ CAD", is also read as one amount, beside its words and never in place of them. With a currency code it finds only that currency.

## Considered Options

- **Nothing in the address.** Dropped: Account details' "Show entries", Back and Reload all need a filtered list to survive.
- **The whole filter in the address.** Dropped: private words and amounts would leak into synced browser history.
- **Remember last-used filters per screen (02 §4.16.1).** Dropped for Entries: coming back to a list still narrowed to yesterday's search looks like missing data.
