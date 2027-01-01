// PreToolUse hook (Bash, PowerShell): refuses `git stash`, which every worktree shares.
// Thin adapter: the rule lives in .agents/guard/rules.mjs, once for every tool.
import { runHook } from '../../.agents/guard/hook.mjs';

runHook('gitStash');
