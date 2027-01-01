// PreToolUse hook (Bash, PowerShell): refuses the shell shapes that stop Claude Code for a person's "Yes".
// Thin adapter: the rule lives in .agents/guard/rules.mjs, once for every tool.
import { runHook } from '../../.agents/guard/hook.mjs';

runHook('stuckPrompts');
