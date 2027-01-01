// PreToolUse hook (Bash, PowerShell): only the Owner or a live Boss Man may start a Boss Man.
// Thin adapter: the rule lives in .agents/guard/rules.mjs, once for every tool.
import { runHook } from '../../.agents/guard/hook.mjs';

runHook('bossmanStart');
