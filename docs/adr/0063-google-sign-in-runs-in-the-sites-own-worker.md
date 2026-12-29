# Google sign-in runs in the site's own Worker, and signing out ends it on every Device

Status: accepted (#32). Extends 02 §5.1.

The login server that 02 §5.1 asks for runs in the same Cloudflare Worker that already serves exospine.app, and only for addresses under `/auth/`. It keeps no state of its own: the Google refresh token lives in one encrypted cookie in the person's browser, and every successful refresh gives that cookie a fresh 400 days. Signing out revokes the access at Google, as 02 §5.1.6 and the privacy page say. Google applies a revoke to everything the person granted to the Google project, so signing out on one Device can end the sign-in on the others too, and the sign-out box says so.

## Considered Options

- **A separate Worker on a subdomain.** Dropped: the cookie and the same-origin check get harder, and there is a second deploy to keep in step.
- **Cloud Run, as for the Remote MCP server ([ADR 0062](0062-remote-mcp-via-cloud-run-and-drive-inbox.md)).** Dropped: cold starts would slow every refresh, and the privacy page names Cloudflare as the sign-in server.
- **A fixed 400 days from sign-in.** Dropped: Google rarely sends a new refresh token, so a person who uses the app every day would be signed out for no reason they could see. An unused sign-in still ends, because Google drops a refresh token after six months without use.
- **Signing out clears only this Device's cookie.** Dropped: kinder to a person with two Devices, but access would stay open at Google after a sign-out on a lost or shared computer, and the privacy page would no longer be true.

## Consequences

- When the Remote MCP server (M5.6) ships in the same Google project, signing out of Exospine is expected to disconnect the AI assistant as well. M5.6 has to say so.
- Changing the key that encrypts the cookie signs everybody out once. No data is lost.
- The Google consent screen has to stay published. In "Testing", Google ends each sign-in after 7 days.
