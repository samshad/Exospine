// PreToolUse hook of Claude Code (file tools, Bash, PowerShell), switched on in `.claude/settings.json`.
// Thin adapter: every rule lives in `rules.mjs`, once for every tool.
import { runHook } from './hook.mjs';

runHook('workflowFiles', 'gitCheck', 'bossmanStart', 'gitStash', 'stuckPrompts', 'tscBuildMode');
