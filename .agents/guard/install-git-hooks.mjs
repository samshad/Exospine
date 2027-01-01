// Puts the Git check in place: `node .agents/guard/install-git-hooks.mjs`, once per clone, safe to repeat.
// Git does not copy hooks with a clone. The hooks call the guard of the main checkout, so all worktrees
// share it; when it is missing or broken, they let Git go on.
// `pre-commit` runs in Node and not in `sh`, which the sandbox of Antigravity cannot start.
// `pre-push` is a shell script, for a hook that was there before stays as `pre-push.local` and runs first.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HOOKS = fileURLToPath(new URL('../../.git/hooks/', import.meta.url));
const CHECK = new URL('./git-check.mjs', import.meta.url).href;
const MARK = 'Exospine guard: made by .agents/guard/install-git-hooks.mjs, change it there.';
// Git for Windows looks up the last word of this line in PATH and starts it without a shell.
const NODE = process.platform === 'win32' ? '#!/bin/node' : '#!/usr/bin/env node';

const SCRIPTS = {
  'pre-commit': `${NODE}
// ${MARK}
process.argv[2] = 'pre-commit';
import(${JSON.stringify(CHECK)}).catch((error) => console.error('Exospine Git check did not run:', error.message));
`,
  'pre-push': `#!/bin/sh
# ${MARK}
git_dir=$(git rev-parse --path-format=absolute --git-common-dir)
guard="$git_dir/../.agents/guard/git-check.mjs"
input=$(cat)
if [ -f "$git_dir/hooks/pre-push.local" ]; then printf '%s\\n' "$input" | "$git_dir/hooks/pre-push.local" "$@" || exit 1; fi
[ -f "$guard" ] || exit 0
printf '%s\\n' "$input" | node "$guard" pre-push
[ $? -eq 3 ] && exit 1
exit 0
`,
};

for (const [name, script] of Object.entries(SCRIPTS)) {
  const file = HOOKS + name;
  if (existsSync(file) && !readFileSync(file, 'utf8').includes('Exospine guard')) {
    if (name !== 'pre-push' || existsSync(`${file}.local`)) {
      throw new Error(`${file} holds another hook: merge the two by hand.`);
    }
    renameSync(file, `${file}.local`);
  }
  writeFileSync(file, script, { mode: 0o755 });
  console.log(`installed ${file}`);
}
