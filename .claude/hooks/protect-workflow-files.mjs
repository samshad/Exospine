// PreToolUse hook (file tools, Bash, PowerShell): the Workflow Governance Lock (Owner + Boss Man ONLY).
// Thin adapter: the rule lives in .agents/guard/rules.mjs, once for every tool.
import { runHook } from '../../.agents/guard/hook.mjs';

runHook('workflowFiles', 'gitCheck');
