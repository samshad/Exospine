# Remote MCP server runs on Cloud Run, reads Drive snapshots directly, and writes an append-only inbox

Status: accepted (#852). Extends 02 §5.1 and §5.3 with an opt-in server boundary for users who connect an AI assistant; users who do not connect an AI assistant keep 02 §5.1's strict guarantee that no server ever sees ledger data.

Non-technical and elderly users abandon finance tracking when logging receipts and answering simple questions ("When did I last buy groceries and how much?") requires opening the web app and filtering by hand. Exposing an official, opt-in Remote MCP server lets people use the AI assistant they already have with zero AI API cost to Exospine and zero server ledger database.

## Decision

- **Separate Cloud Run service (`mcp.exospine.app`) on Always Free.** The MCP server lives in its own isolated Node.js 26 package (`servers/mcp/`) and deploys to Google Cloud Run in a Tier 1 Always Free region (`us-east1` or `us-central1`) with `--min-instances=0`, `--max-instances=3`, Artifact Registry cleanup (latest 2 images), and a low billing alert. It shares Exospine's GCP OAuth project so both can reach the user's hidden Google Drive `appDataFolder`, while `exospine.app`'s Cloudflare Worker stays strictly stateless and blind to ledger data.
- **Stateless OAuth 2.1 with zero server storage.** Built on `@modelcontextprotocol/sdk` (`mcpAuthRouter` and stateless `StreamableHTTPServerTransport`), sealing `client_id`, 60-second PKCE authorization codes, access tokens, and refresh tokens with AES-256-GCM under one server secret. No database, Firestore, or KV holds user tokens at rest. Scopes are `openid`, `email`, and `drive.appdata` only (never `drive.file`).
- **Read M5.2 Device snapshots directly; write append-only `v1-mcp-inbox-*` files.** Reads merge M5.2's plain JSON Device snapshots (`formatVersion: 1`, [ADR 0023](0023-backup-snapshot-envelope-v1.md)) sequentially in pure TypeScript using the exact `domain/sync` merge engine shared with `exospine.app`, overlay pending inbox files, and cache the merged view in RAM keyed by Drive revision IDs. Writes never touch a Device file: each `create_entries` call writes one immutable `v1-mcp-inbox-<ts>-<uuid>.json` file carrying deterministic server-assigned `EntryId`s, `created_at = updated_at = <serverUtcMs>`, and the current `restoreEpoch`.
- **Idempotent drain and no resurrection.** `exospine.app` drains inbox files atomically using the inbox's exact IDs and timestamps (skipping IDs already present or beaten by a newer Delete Marker), runs M5.3 Needs Attention checks, skips Saved Title auto-learning, **uploads its own Device snapshot first**, and **deletes the inbox files from Drive second**.
- **Read Q&A + Create Entries/Transfers only.** Exposes `get_context`, `search_entries` (capped), `get_balances_and_totals` (per currency, zero conversion), and `create_entries` (max 25 per call: Standard Entries including Refunds, Tax Rate, Hand-entered Tax, and Transfers; explicit Civil Date required so UTC never shifts evening purchases). No Category creation, no edit, no delete, and no full-ledger dump.
- **Standard `appDataFolder` stays unencrypted.** Google Drive hides `appDataFolder` from the Drive UI so family or children browsing Drive cannot see sync files, elderly users face zero passphrase-lockout risk, and Remote MCP works cleanly. True zero-knowledge Sync Passphrase encryption remains a future opt-in power-user mode that disables cloud MCP when enabled.
- **Calm cross-Device review.** Additive nullable columns on `entries` (`created_via`, `reviewed_at`; migration `0560-0569`) mark MCP-added Entries until reviewed or edited across Devices without breaking Backup format v1.

## Considered Options

- **Cloudflare Workers Free + `ai-context.json` summary file.** Dropped: bounded history cannot answer older Q&A questions ("when did I last pay the dentist?"), and keeping a separate summary file fresh across multiple Devices adds sync complexity and staleness bugs.
- **Cloudflare Workers Free reading M5.2 snapshots directly.** Dropped: multi-year multi-Device ledgers risk hitting Cloudflare Free's 10 ms CPU cap without upgrading to Paid ($5/mo), whereas Cloud Run Always Free gives 180,000 vCPU-seconds/month with generous RAM and native Node.js 26.
- **Cloud Run + Firestore Free for OAuth state.** Dropped: adds an extra GCP database service to maintain and stores encrypted grants at rest when stateless AES-256-GCM sealed tokens already satisfy OAuth 2.1 with zero storage.
- **Mandatory Drive encryption in M5.2 (user passphrase or server-sealed key).** Dropped: a user passphrase breaks Remote MCP Q&A and risks permanent lockout for non-technical users; a server-sealed key breaks local-first independence if the server key is ever lost.
- **Allowing MCP to create Categories or edit/delete Entries.** Dropped: LLMs frequently create duplicate Category clutter, and destructive writes widen prompt-injection blast radius and Large-Deletion Brake risk.

## Consequences

- M5.2 must keep `domain/sync` snapshot merge pure TypeScript (zero browser, DOM, or SQLite imports) and safely ignore `v1-mcp-inbox-*` files until M5.6 ships (except on Erase All Data).
- M5.3 must expose its post-sync Needs Attention check so M5.6's inbox drain can reuse it directly.
- `public/privacy.html` must be updated when M5.6 ships to disclose the opt-in `mcp.exospine.app` relay.
