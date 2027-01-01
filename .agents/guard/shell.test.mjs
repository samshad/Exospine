// Tests for the shell reader and for what the lock on workflow files sees in a command.
// Run on dev with: node --test .agents/guard/shell.test.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { coversProtected, isProtectedPath } from './protected.mjs';
import { commandsIn } from './shell.mjs';
import { liftsCap, startsIn, startsOrchestrator } from './starts.mjs';
import { writesIn } from './writes.mjs';

const names = (text, powershell) => commandsIn(text, { powershell }).map(({ name }) => name);
const changes = (text, options) => 
  writesIn(text, options).some((path) => isProtectedPath(path) || coversProtected(path, options?.folder));

describe('the shell reader', () => {
  it('finds each command and keeps quoted text whole', () => {
    assert.deepEqual(names(`cd x && git commit -m "a; b > c" | tee .tmp/o; ls`), ['cd', 'git', 'tee', 'ls']);
    assert.deepEqual(commandsIn(`git commit -m 'a; b'`)[0].args, ['commit', '-m', 'a; b']);
    assert.deepEqual(names("# don't stop\nls"), ['ls']);
  });
  it('gets through broken text', () => {
    for (const text of [')', 'ls) ) x', '(((', '"', "'", '`', '$(', '>', '<<', '<<X', '@"\n', '\\', '|||', '{ } }', 'env', 'npx -p', 'cmd /c', '']) {
      for (const powershell of [true, false]) assert.ok(Array.isArray(commandsIn(text, { powershell })), text);
    }
  });
  it('looks through wrappers, nested shells and blocks', () => {
    for (const text of [
      'timeout 60 claude -p hi',
      'A=1 env B=2 claude',
      'npx --yes @anthropic-ai/claude-code@latest -p hi',
      'bash -c "claude -p hi"',
      'cmd /c claude -p hi',
      'pwsh -Command "claude -p hi"',
      'Start-Process -FilePath claude -ArgumentList "-p hi"',
      'x=$(claude -p hi)',
      'echo "$(claude -p hi)"',
      'if (Test-Path x) { claude -p hi }',
      '$r = claude -p hi',
      '& "C:/Program Files/a b/claude.exe" -p hi',
    ]) {
      assert.ok(names(text).some((name) => name.startsWith('claude')), text);
    }
  });
  it('follows continued lines, heredocs and here-strings', () => {
    assert.deepEqual(commandsIn('orca a \\\n  b')[0].args, ['a', 'b']);
    assert.deepEqual(commandsIn('orca a `\n  b', { powershell: true })[0].args, ['a', 'b']);
    const [cat, ls] = commandsIn("cat > .tmp/x <<'EOF'\nrm AGENTS.md; don't\nEOF\nls");
    assert.deepEqual([cat.name, cat.writes, cat.input, ls.name], ['cat', ['.tmp/x'], "rm AGENTS.md; don't", 'ls']);
    assert.deepEqual(names("$s = @'\nit's; rm x\n'@\nls", true).at(-1), 'ls');
  });
});

describe('the lock on workflow files, in the shell', () => {
  it('sees every ordinary way to change one', () => {
    for (const text of [
      'rm -rf .agents',
      'git restore .',
      'git checkout -- .',
      'git reset --hard HEAD',
      'rm -rf docs',
      'git mv docs documentation',
      'npx prettier --write .',
      'npx prettier --write "docs/**/*.md"',
      "sed -i 's/a/b/' *.md",
      'cp .tmp/AGENTS.md .',
      'curl -s x -o AGENTS.md',
      'Invoke-WebRequest x -OutFile AGENTS.md',
      'Copy-Item .tmp/a.md AGENTS.md -ErrorAction Stop',
      'find docs/agents -name "*.md" -exec rm {} +',
      'rm .agents/*',
      'git mv docs/agents docs/a',
      'cd docs && rm DELIVERY.md',
      'cd .agents/skills/bossman && echo x > SKILL.md',
      'git checkout origin/master -- AGENTS.md',
      'git -C docs restore DELIVERY.md',
      'npx prettier --write AGENTS.md docs/DELIVERY.md',
      'sed -i.bak s/a/b/ AGENTS.md',
      'sed -Ei s/a/b/ AGENTS.md',
      "perl -pi -e 's/a/b/' AGENTS.md",
      'touch .agents/new.md',
      'mkdir .agents/skills/new',
      'rm agents.md',
      'ren AGENTS.md A.md',
      'del AGENTS.md',
      'cp a.md docs/../AGENTS.md',
      'Copy-Item -Destination AGENTS.md -Path a.md',
      `node -e "fs.writeFileSync('AGENTS.md', '')"`,
      `python -c "open('AGENTS.md','w').write('')"`,
      'echo AGENTS.md | xargs rm',
      'Get-ChildItem .agents | Remove-Item',
      "$f = 'AGENTS.md'; Remove-Item $f",
      'for f in AGENTS.md; do rm "$f"; done',
      'F=CLAUDE.md; echo x >> $F',
      "Get-ChildItem .agents | ForEach-Object { Remove-Item $_ }",
      'echo x 2>/dev/null >> CLAUDE.md',
      'bash -c "rm AGENTS.md"',
    ]) {
      assert.equal(changes(text), true, text);
    }
  });
  it('lets everyone read, copy out and talk about them', () => {
    for (const text of [
      'cat docs/DELIVERY.md > .tmp/d.md',
      'cp AGENTS.md .tmp/a.md',
      'grep -n "=>" .agents/guard/rules.mjs | tee .tmp/o.txt',
      'git log --format="%an <%ae>" -- AGENTS.md',
      'git commit -m "Follow AGENTS.md: a -> b"',
      'git restore --staged AGENTS.md',
      'cd .worktrees/a && git restore . && rm -rf docs',
      'git checkout -b docs',
      'rm -rf .tmp/x src/old',
      'Get-Content AGENTS.md | Set-Content .tmp/a.md',
      'Get-Content docs/agents/worktrees.md | Select-String junction | Out-File .tmp/o.txt',
      'find docs/agents -name "*.md" -exec wc -l {} +',
      'grep -rn "unlink" ".agents/guard"',
      'test -f AGENTS.md || touch .tmp/missing',
      '(cd .agents && ls) && echo ok > .tmp/o.txt',
      "Add-Content .tmp/files.txt 'AGENTS.md'",
      'cp AGENTS.md .tmp/proposal/AGENTS.md',
      'git checkout dev',
      'rm .tmp/x.md && cat AGENTS.md',
      'orca orchestration send --body "I read AGENTS.md -> all fine"',
      'node --test .agents/guard/guard.test.mjs 2>&1 | tail -3',
      'sed -n 1,5p AGENTS.md 2>$null',
      'for f in AGENTS.md; do cat "$f"; done',
      'npm run check > "$log"; node scripts/check-trailers.mjs .worktrees/a',
      'M=.tmp/m.txt; echo x > $M; cat AGENTS.md',
    ]) {
      assert.equal(changes(text), false, text);
    }
    assert.equal(changes('rm DELIVERY.md', { folder: 'E:/repo/docs' }), true);
    assert.equal(isProtectedPath('C:\\Users\\me\\.claude\\projects\\p\\memory\\note.md'), false);
    assert.equal(isProtectedPath('E:\\repo\\.Agents\\Workflow.config.json'), true);
  });
});

describe('text handed to an agent', () => {
  it('is a command only at its very start, in every launch', () => {
    for (const [is, name] of [[startsOrchestrator, 'bossman resume'], [liftsCap, 'ignore-context-rule']]) {
      for (const text of [
        `orca --environment local agent launch --prompt "/${name}"`,
        `orca terminal send --terminal t --text "/${name}" --enter`,
        `orca terminal split --command "claude '/${name}'"`,
        `claude --model opus "/${name}"`,
        `echo "/${name}" | claude`,
        `P="/${name}"; claude "$P"`,
      ]) {
        assert.equal(is(text), true, text);
      }
      for (const text of [
        `orca terminal send --terminal t --text "Boss Man will run /${name} soon"`,
        `orca orchestration send --body "/${name}"`,
        `grep -rn "/${name}" docs`,
      ]) {
        assert.equal(is(text), false, text);
      }
    }
  });
  it('starts an agent from a terminal only when it is a command', () => {
    const typed = (text) => startsIn(`orca terminal send --terminal t --text "${text}" --enter`).length;
    assert.equal(typed('claude -p hi'), 1);
    assert.equal(typed('claude is done with it'), 0);
  });
});
