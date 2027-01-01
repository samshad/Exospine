// Puts the Git check in place: `node .agents/guard/install-git-hooks.mjs`, once per clone, safe to repeat.
// Git does not copy hooks with a clone. A hook that was there before stays, as `<name>.local`, and runs first.
// The hooks call the guard of the main checkout, so all worktrees share it; without the file they pass.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HOOKS = fileURLToPath(new URL('../../.git/hooks/', import.meta.url));
const MARK = '# Exospine guard';

const START = `#!/bin/sh
${MARK}: made by .agents/guard/install-git-hooks.mjs, change it there.
git_dir=$(git rev-parse --path-format=absolute --git-common-dir)
guard="$git_dir/../.agents/guard/git-check.mjs"
`;
const END = `[ $? -eq 3 ] && exit 1
exit 0
`;

const SCRIPTS = {
  'pre-commit': `${START}if [ -f "$git_dir/hooks/pre-commit.local" ]; then "$git_dir/hooks/pre-commit.local" "$@" || exit 1; fi
[ -f "$guard" ] || exit 0
node "$guard" pre-commit
${END}`,
  'pre-push': `${START}input=$(cat)
if [ -f "$git_dir/hooks/pre-push.local" ]; then printf '%s\\n' "$input" | "$git_dir/hooks/pre-push.local" "$@" || exit 1; fi
[ -f "$guard" ] || exit 0
printf '%s\\n' "$input" | node "$guard" pre-push
${END}`,
};

for (const [name, script] of Object.entries(SCRIPTS)) {
  const file = HOOKS + name;
  if (existsSync(file) && !readFileSync(file, 'utf8').includes(MARK)) {
    if (existsSync(`${file}.local`)) throw new Error(`${file} and ${name}.local both exist: merge them by hand.`);
    renameSync(file, `${file}.local`);
  }
  writeFileSync(file, script, { mode: 0o755 });
  console.log(`installed ${file}`);
}
