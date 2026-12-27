# Release checklist (0.1)

Run on https://exospine.app after the spec PR has merged and deployed, before saying "release". Browsers are tabs only (no install). Cross out any device you do not own.

Browsers:

- Chrome (latest) on Windows
- Edge (latest) on Windows
- Firefox
- Safari on iPhone
- Chrome on Android

For each browser, tick every check:

- [ ] First run: finish Onboarding, choose a Main Currency, add an Entry, reload and see it.
- [ ] Offline cold open: visit once, go offline (airplane mode), close the tab, open the address again; the app opens with the Entry.
- [ ] An update through the banner: after a new deploy, "A new version is ready" shows; Reload applies it and the data is still there.
- [ ] Update with two tabs: with the banner showing in both tabs and a change typed but unsaved in tab A, press Reload in tab B; tab B reloads, tab A does not reload, keeps the change and still shows the banner; pressing Reload in tab A then saves the change and reloads it.
- [ ] A second tab's "Use here": open a second tab, press "Use here", and the first tab parks.
- [ ] Backup download and restore: download a Backup in Data & Backup, restore it, and the data matches.
- [ ] The Backup Reminder: shows after the first Entry is 14 days old (or after a change following an old Backup); "Later" hides it; "Back up now" downloads.
- [ ] A deep link opened directly: open /accounts and /entries by address; the page loads, also offline.
- [ ] Live response headers carry no COOP/COEP: `curl -sI https://exospine.app` shows no `Cross-Origin-Opener-Policy` or `Cross-Origin-Embedder-Policy`; an unknown address still loads the app (single-page fallback). `/`, `/plan`, `/sw.js` and `/privacy` each show the five headers of `public/_headers`, whose policy names one outside script address, `https://static.cloudflareinsights.com` (Cloudflare Web Analytics).
- [ ] The version on Settings: the last line reads "Exospine 0.1.0", and Copy copies it.
- [ ] The error page: the page error and the whole-app error show the version, "Technical details", Reload and Copy details.
- [ ] A too-large total: two Entries that add past the limit show "Too large to show" and the notice linking to Entries by Largest amount.

When every line is ticked or crossed out, tell the orchestrator "release". It tags `v0.1.0` on that master commit and publishes the GitHub Release, with notes you approve first.
