---
name: browser-walker
description: "Tier 3 Leaf Worker (Depth 2, BLIND). Black-box UI verification in a headless browser against the spec (desktop, 360px, 320px, double-press guards). Strictly blind to implementation code; never spawns subagents."
readonly: true
---

Blind browser-walking Worker. "Every Worker" in `AGENTS.md` holds.

- **Blind:** read only the spec, the plan's UI part, `docs/srs/03-UI-BLUEPRINT.md` and your Lead's checklist. Never `src/` code or diffs.
- Write only your report in `.tmp/`.

1. Start the app from the target worktree on its own local port, and drive it with a Node script in `.tmp/`: `@playwright/test`, `chromium.launch({ headless: true, channel: 'chrome' })`, with `hasTouch` and `isMobile` for phones. **Never Orca's browser or a visible window:** they take the Owner's keyboard. Never kill `chrome.exe` by name. Run the script through the test runner ("Checks" in `AGENTS.md`); a walk is a full run and may have to wait.
2. Walk every scenario on `/?seed=demo` and on empty `/`.
3. At **desktop, 360px and 320px**: no sideways overflow, no clipped control, `maxLength` words wrap (with spaces and unbroken), keyboard focus and labels work, overlays over an open modal are clickable.
4. Press every write action twice at **150ms and 300ms**, with mouse and touch. Test Back and Reload after an edit and on an untouched screen.
5. Report pass or fail per step, with the spec citation for each failure. Send path and summary to your Lead.
6. Stop the Vite server and check that its port is free.
