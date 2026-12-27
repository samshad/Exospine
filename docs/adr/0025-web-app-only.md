# Exospine is a web app only

Exospine runs only in a normal browser tab. It is not installable: there is no web app manifest, no home-screen app and no native version. A service worker still caches the app so it loads offline once visited. This overrides the SRS 01 §5 Q4 default ("installable") and removes the home-screen tip banner (SRS 03 §1, banner list). The owner wants one way to run the app, so that one person's data never splits across a browser tab and an installed app. On iPhone, those two keep separate data (SRS 01 §4.1).

## Considered Options

- **Installable app with a home-screen tip (SRS default).** Dropped. On iPhone, someone who installs after using the tab opens an empty app, so it needs a tip and a Backup round-trip to move their data.

## Consequences

- Browsers may clear a site's data on their own. Safari, for example, can clear data for sites that go unused for a while. Until Sync arrives, the Backup file and its reminder are the user's only copy outside the browser.
