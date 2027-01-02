// PreToolUse hook of Antigravity CLI, switched on in `.agents/hooks.json`: the same rules as in Claude Code.
// Left out: `stuckPrompts`, which is about the approval prompts of Claude Code alone.
import { runHook } from './hook.mjs';

runHook('workflowFiles', 'gitCheck', 'mergeLock', 'bossmanStart', 'capLift', 'chainOfCommand', 'startFolder', 'gitStash', 'tscBuildMode', 'testRuns', 'startCaps', 'blindWall');
