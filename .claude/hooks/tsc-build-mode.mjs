// PreToolUse hook (Bash, PowerShell): refuses a `tsc` run that type-checks nothing.
// Thin adapter: the rule lives in .agents/guard/rules.mjs, once for every tool.
import { runHook } from '../../.agents/guard/hook.mjs';

runHook('tscBuildMode');
