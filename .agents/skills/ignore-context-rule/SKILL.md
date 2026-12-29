---
name: ignore-context-rule
description: "Owner-only override: disables the hard context-window cap (enforce-context-cap.mjs) for THIS session only. Never invoked by Boss Man, Leads, or Workers."
disable-model-invocation: true
---

# Ignore Context Rule (Owner-Only, This Session Only)

The **Owner** has explicitly invoked `/ignore-context-rule` in this session.

- `.agents/hooks/enforce-context-cap.mjs` now exempts **this session only** from the hard context-window tool block (across both Claude Code and Antigravity CLI).
- Subagents and all other sessions remain strictly bound by the configured `contextLimits` in `.agents/workflow.config.json`.
- **Strict governance rule:** No agent (Boss Man, Lead, or Worker) may ever invoke, suggest invoking automatically, or pass `/ignore-context-rule` to another session. Only the Owner may type it directly.

Acknowledge briefly in one line that the forced context-cap block is lifted for this session only, and continue the Owner's work.
