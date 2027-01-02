// PreToolUse hook of Claude Code (file tools, shells, helper agents), switched on in `.claude/settings.json`.
// Thin adapter: every rule lives in `rules.mjs`, once for every tool.
import { runHook } from './hook.mjs';

runHook('workflowFiles', 'gitCheck', 'mergeLock', 'bossmanStart', 'capLift', 'chainOfCommand', 'startFolder', 'gitStash', 'stuckPrompts', 'tscBuildMode', 'testRuns', 'startCaps', 'blindWall');
