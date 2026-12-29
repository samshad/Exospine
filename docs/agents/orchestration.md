# Orchestration, Model Routing & Context Handoffs

All concurrency caps, profiles (`normal` / `low-cpu`), throttle mode, context limits, retry caps, watchdog timers, Away Mode flags, and model/effort routing live in one single source of truth: [`.agents/workflow.config.json`](../../.agents/workflow.config.json).

## 1. Strict 3-Tier Orca Tree (Depth 0 → 1 → 2)

- **Depth 0 — Boss Man (`/bossman`):** Runs on whichever platform the Owner starts (`claude` or `gemini`). Spawns **only** Tier 2 Specialized Leads via Orca orchestration. Never spawns leaf Workers directly.
- **Depth 1 — 5 Specialized Leads:** `lead-architect`, `lead-core-data`, `lead-frontend-ux`, `lead-qa-verification` (100% blind), and `lead-release-security`. Each runs with `orchestration` + its single role skill. Spawns **only** Tier 3 leaf Workers. Never spawns another Lead and never commands a peer Lead directly — all cross-Lead handoffs and escalations route through Boss Man.
- **Depth 2 — 5 Leaf Workers:** `explorer`, `implementer`, `test-writer`, `browser-walker`, and `specialist` (`.agents/agents/<name>/agent.md`). **Strictly leaf nodes:** zero nested subagent spawning. (Skills that spawn parallel subagents, such as `code-review`, may only be invoked by Depth-1 Leads.)

## 2. Live Config Reload & Throttling

- **Boss Man** reads `.agents/workflow.config.json` on every Lead dispatch and every watchdog check.
- **Every Lead** re-reads `.agents/workflow.config.json` right before every Worker spawn and obeys `maxConcurrentLeads`, `maxTotalWorkers`, `maxWorkersPerLead`, and `throttleMode`.
- **`graceful-drain` (default):** when a cap is lowered live, in-flight Workers finish cleanly and no new Workers spawn until active count is below the new cap. `immediate-stop` is used only when the Owner explicitly requests an immediate halt.

## 3. Model & Effort Routing (from `.agents/workflow.config.json`)

- **Default Lead & Worker platform (`leadAndWorkerPlatform`):** Set in `.agents/workflow.config.json` (currently `"claude"`). Boss Man spawns all Tier 2 Leads and Leads spawn all Tier 3 Workers on that platform (regardless of which platform Boss Man itself runs on) unless the Owner explicitly overrides it.

| Role                                           | Claude Code         | Antigravity CLI (`agy`) |
| ---------------------------------------------- | ------------------- | ----------------------- |
| Boss Man (handoff default)                     | `opus` (`medium`)   | `neon` (`medium`)       |
| Specialized Leads (all 5)                      | `opus` (`medium`)   | `neon` (`medium`)       |
| `specialist` (read-only verifier)              | `opus` (`medium`)   | `neon` (`medium`)       |
| `implementer`, `test-writer`, `browser-walker` | `sonnet` (`medium`) | `helium` (`medium`)     |
| `explorer` (read-only search)                  | `haiku` (`medium`)  | `helium` (`medium`)     |

## 4. Worker Sizing, Retries & WIP Commit Rule

- **Sizing:** never size a Worker by file count. Size by: (1) one cohesive goal, (2) zero open architectural decisions, and (3) **≤120k token target budget** (hard cap **`<200k`**).
- **Retry caps:** a Worker stops and escalates to its Lead after **3 fix attempts** (`retries.workerFixAttempts: 3`). A Lead stops retrying and escalates to Boss Man after **2 separate Workers** fail the same task (`retries.leadEscalateAfterWorkerFails: 2`).
- **WIP commit rule:** if a writing Worker stops early or hits its context cap, it commits on its task branch with message prefix `"Work in progress: ..."` naming what is incomplete/red, with all three `Co-authored-by:` trailers, and never claims a check passed that did not. A WIP branch is never merged until a later commit is green.

## 5. Context Limits & Handoff Hygiene

| Tier | Proactive Handoff | Hard Cap | Who Starts Replacement |
| --- | --- | --- | --- |
| Boss Man (Depth 0) | `200k` tokens | `250k` tokens | Boss Man persists `.tmp/boss-man/state.md` and hands off to `/bossman resume` on the same platform using its default model (unless Owner specifies another); once setup is complete and no live workers remain on the old session, rename the new tab to `BOSS MAN` and close the old Boss Man session/tab |
| Specialized Lead (Depth 1) | `180k` tokens | `230k` tokens | **Boss Man** (from Depth 0, so the replacement stays at Depth 1) |
| Leaf Worker (Depth 2) | `120k` target | `200k` tokens | Owning Lead |

### Orca Lead Handoff Protocol

1. **Self-contained handoff file:** write one file in `.tmp/` carrying every standing rule, decision, open check, and next action (copied forward — never chain to older handoff files).
2. **Old terminal stays open while Workers are live:** any Worker started by the old Lead routes its asks and `worker_done` back to the old terminal. Keep it open until live Workers finish or receive the new Lead's handle.
3. **Notify & inbox read:** before closing, the old Lead sends every live Worker and Boss Man one line with the new Lead's terminal handle. The new Lead reads `orca orchestration inbox --terminal run:<run-id> --limit 20` first.
4. **Close cleanly:** once zero Workers route to the old Lead terminal, Boss Man closes the old Lead tab.
