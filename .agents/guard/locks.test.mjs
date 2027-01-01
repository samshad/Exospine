// Tests for merging, the orders of Sub Boss Men, the check of the settings and the watch on protected files.
// Run on dev with: node --test .agents/guard/locks.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { configProblems, problemsIn, readConfig } from './config.mjs';
import { subBossManRefusal, subBossMen } from './orders.mjs';
import { decide } from './rules.mjs';
import { testCopy } from './test-copy.mjs';
import { writesIn } from './writes.mjs';

const copy = testCopy();
const call = (role, command) => ({
  kind: 'shell',
  command,
  paths: [],
  folder: copy.root,
  powershell: false,
  subagent: false,
  role: () => role,
  isBossMan: () => role === 'bossMan',
  isBossManTranscript: () => role === 'bossMan',
});

describe('merging a pull request', () => {
  const MERGES = [
    'gh pr merge 12 --squash',
    'gh -R a/b pr merge 12',
    'gh pr merge --auto 12',
    'cd x && gh pr merge',
    "bash -c 'gh pr merge 12'",
    'gh api -X PUT repos/a/b/pulls/12/merge',
    'gh api repos/a/b/pulls/12/merge --method PUT',
    "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'",
    'curl -X PUT https://api.github.com/repos/a/b/pulls/12/merge',
  ];
  it('is for Boss Man alone among the agents', () => {
    for (const command of MERGES) {
      for (const role of ['subBossMan', 'lead', 'worker', 'explorer']) {
        assert.match(decide(call(role, command), ['mergeLock']) ?? '', /Merge Lock/, `${role}: ${command}`);
      }
      for (const role of ['bossMan', null]) assert.equal(decide(call(role, command), ['mergeLock']), null, command);
    }
  });
  it('leaves everything else about pull requests alone', () => {
    for (const command of [
      'gh pr view 12 --json mergeable',
      'gh pr create --title "Merge the lists" --body-file .tmp/b.md',
      'gh pr comment 12 --body "gh pr merge is for Boss Man"',
      'gh api repos/a/b/pulls/12/merge',
      'gh pr merge --help',
      'git merge --no-ff task/a',
      'git merge origin/master',
      'grep -rn "gh pr merge" docs',
    ]) {
      assert.equal(decide(call('lead', command), ['mergeLock']), null, command);
    }
  });
});

describe('the order for a Sub Boss Man', () => {
  const config = (maxSubBossMen) => ({ activeProfile: 'a', profiles: { a: { maxSubBossMen } } });
  const ordered = (slug, issue, status = null) => ({ slug, issue, status });

  it('must be on file for that issue', () => {
    assert.match(subBossManRefusal({ issue: '1' }, config(2), []), /no written order/);
    assert.match(subBossManRefusal({}, config(2), []), /name the issue/);
    assert.equal(subBossManRefusal({ issue: '1' }, config(2), [ordered('a', '1')]), null);
    assert.match(subBossManRefusal({ issue: '1' }, config(2), [ordered('a', '1', 'RUNNING')]), /running already/);
    assert.match(subBossManRefusal({ issue: '1' }, config(2), [ordered('a', '1', 'DONE')]), /used up/);
    assert.equal(subBossManRefusal({ issue: '1' }, config(2), [ordered('a', '1', 'DONE'), ordered('a2', '1')]), null);
  });
  it('counts those that are not done against the profile', () => {
    const two = [ordered('a', '1', 'RUNNING'), ordered('b', null, 'HANDOFF READY'), ordered('c', '3')];
    assert.match(subBossManRefusal({ issue: '3' }, config(2), two), /2 of at most 2/);
    assert.equal(subBossManRefusal({ issue: '3' }, config(3), two), null);
    assert.equal(subBossManRefusal({ issue: '3' }, config(null), two), null);
    assert.equal(subBossManRefusal({ issue: '3' }, config(2), [ordered('a', '1', 'DONE'), ...two.slice(1)]), null);
  });
  it('counts an order only once it was started', () => {
    const three = ['1', '2', '3'].map((issue) => ordered(`s${issue}`, issue));
    assert.equal(subBossManRefusal({ issue: '1' }, config(2), three), null);
    for (const one of three.slice(0, 2)) one.isStarted = true;
    assert.equal(subBossManRefusal({ issue: '2' }, config(2), three), null, 'again, when it died at once');
    assert.match(subBossManRefusal({ issue: '3' }, config(2), three), /2 of at most 2/);
  });
  it('starts none on a profile with 0 or without a readable limit', () => {
    assert.match(subBossManRefusal({ issue: '1' }, config(0), [ordered('a', '1')]), /allows no Sub Boss Man/);
    assert.match(subBossManRefusal({ issue: '1' }, config(undefined), [ordered('a', '1')]), /cannot be read/);
    assert.match(subBossManRefusal({ issue: '1' }, { profiles: {} }, [ordered('a', '1')]), /cannot be read/);
  });
  it('is enough to resume on any profile, until the work is done', () => {
    for (const max of [0, 2, undefined]) {
      assert.equal(subBossManRefusal({ slug: 'a' }, config(max), [ordered('a', '1', 'HANDOFF READY')]), null);
    }
    assert.match(subBossManRefusal({ slug: 'a' }, config(2), [ordered('a', '1', 'DONE')]), /nothing to resume/);
    assert.match(subBossManRefusal({ slug: 'b' }, config(2), [ordered('a', '1', 'RUNNING')]), /no `.tmp/);
  });
  it('is read from the folder of each Sub Boss Man', () => {
    copy.order('one', 1, 'PR GREEN');
    copy.order('two', null, 'RUNNING');
    copy.write('.tmp/sub-boss-man/three/order.md', "Issue: #3\nOwner's words:\n");
    const known = subBossMen(join(copy.root, '.tmp', 'sub-boss-man'));
    assert.deepEqual(known.sort((a, b) => a.slug.localeCompare(b.slug)), [
      { slug: 'one', issue: '1', isStarted: false, status: 'PR GREEN' },
      { slug: 'three', issue: null, isStarted: false, status: null },
      { slug: 'two', issue: null, isStarted: false, status: 'RUNNING' },
    ]);
  });
});

describe('the settings', () => {
  it('have no fault now', () => assert.deepEqual(configProblems(), []));
  it('name each missing or misspelt one', () => {
    const broken = readConfig();
    broken.activeProfile = 'norml';
    delete broken.contextLimits.warningStepsK;
    delete broken.profiles.normal.maxSubBossMen;
    broken.contextLimits.lead.hardCapK = '250';
    const found = problemsIn(broken).join('\n');
    for (const name of ['"norml" is no profile', 'warningStepsK` is missing', 'normal.maxSubBossMen` is missing', 'lead.hardCapK` is not valid']) {
      assert.ok(found.includes(name), name);
    }
    assert.equal(problemsIn(broken).length, 4);
    const away = readConfig();
    away.awayMode.enabled = 'yes';
    away.awayMode.expiresAt = 'tomorrow';
    away.throttleMode = 'gracefull';
    away.contextLimits.lead.proactiveHandoffK = away.contextLimits.lead.hardCapK + 1;
    assert.equal(problemsIn(away).length, 4);
    delete away.awayMode;
    assert.match(problemsIn(away).join(), /awayMode.enabled` is missing/);
    assert.match(configProblems(join(copy.root, 'gone.json'))[0], /cannot be read/);
  });
});

describe('a script that rewrites the whole folder', () => {
  it('is refused to a Lead in the main checkout only', () => {
    const root = fileURLToPath(new URL('../..', import.meta.url));
    const at = (folder, command) => decide({ ...call('lead', command), folder }, ['workflowFiles']);
    for (const command of ['npm run format', 'npm run lint:fix']) {
      assert.match(at(root, command) ?? '', /Governance Lock/);
      assert.equal(at(`${root}/.worktrees/a`, command), null);
      assert.equal(at(root, command.replace('npm', 'npm --prefix .worktrees/a')), null);
    }
  });
});

describe('a crash in one rule', () => {
  it('does not switch off the rules after it', () => {
    const crashing = { ...call('lead', 'git stash'), role: () => assert.fail('crash') };
    const starts = { ...crashing, command: 'claude -p "ROLE: explorer"; git stash' };
    assert.match(decide(starts, ['chainOfCommand', 'gitStash']), /stash/);
    assert.throws(() => decide({ ...starts, command: 'claude -p "ROLE: explorer"' }, ['chainOfCommand', 'gitStash']), /crash/);
  });
});

describe('patches, archives and awk', () => {
  it('count as writing what they name', () => {
    copy.write('.tmp/a.patch', '--- a/src/a.ts\n+++ b/AGENTS.md\n');
    for (const [command, path] of [
      ['git apply .tmp/a.patch', 'AGENTS.md'],
      ['tar -xzf a.tgz -C .agents', '.agents'],
      ['unzip a.zip -d docs', 'docs'],
      ["awk -i inplace '{print}' AGENTS.md", 'AGENTS.md'],
    ]) {
      const found = writesIn(command, { folder: copy.root }).map((each) => each.replaceAll('\\', '/'));
      assert.ok(found.some((each) => each.endsWith(`/${path}`)), command);
    }
    for (const command of ['git apply --check .tmp/a.patch', 'tar -czf a.tgz .agents', 'tar --exclude x -tf a.tgz', 'unzip -l a.zip', "awk '{print}' AGENTS.md"]) {
      assert.deepEqual(writesIn(command, { folder: copy.root }), [], command);
    }
  });
});

const PLATFORMS = {
  claude: {
    rows: (text) => [{ type: 'user', message: { content: text } }],
    before: (file, session) => ({ session_id: session, transcript_path: file, cwd: copy.root, tool_name: 'Bash', tool_input: { command: 'node x.mjs' } }),
    after: (file, session) => ({ ...PLATFORMS.claude.before(file, session), hook_event_name: 'PostToolUseFailure' }),
    message: (answer) => answer?.hookSpecificOutput.additionalContext ?? '',
  },
  agy: {
    rows: (text) => [{ type: 'USER_INPUT', source: 'USER_EXPLICIT', content: `<USER_REQUEST>\n${text}\n</USER_REQUEST>` }],
    after: (file, session) => ({ conversationId: session, rootConversationId: session, transcriptPath: file }),
    before: (file, session) => ({
      ...PLATFORMS.agy.after(file, session),
      toolCall: { name: 'run_command', args: { CommandLine: 'node x.mjs', Cwd: copy.root } },
    }),
    message: (answer) => answer?.injectSteps?.[0].systemMessage.systemMessage ?? '',
  },
};

for (const [platform, as] of Object.entries(PLATFORMS)) {
  describe(`what a command did unseen, in ${platform}`, () => {
    const run = (script, payload) => {
      const { stdout } = spawnSync(process.execPath, [script], { env: copy.env, input: JSON.stringify(payload), encoding: 'utf8' });
      return stdout.trim() ? JSON.parse(stdout) : null;
    };
    const session = (name, text) => {
      const file = join(copy.root, `${platform}-${name}.jsonl`);
      writeFileSync(file, as.rows(text).map((row) => JSON.stringify(row)).join('\n'));
      const id = `${platform}-${name}`;
      // The word about its role comes once; these tests are about the others.
      if (/^ROLE: lead/.test(text)) run(join(copy.hooks, 'session-notices.mjs'), as.after(file, id));
      return {
        before: () => run(join(copy.guard, `${platform}.mjs`), as.before(file, id)),
        after: () => as.message(run(join(copy.hooks, 'session-notices.mjs'), as.after(file, id))),
      };
    };

    it('is told to that session and to Boss Man, once', () => {
      const lead = session('lead', 'ROLE: lead-core-data\nShip it.');
      const boss = session('boss', platform === 'agy' ? '/bossman' : '<command-name>/bossman</command-name>');
      lead.before();
      assert.equal(lead.after(), '');
      lead.before();
      copy.write('.agents/skills/x/SKILL.md', `changed by ${platform}`);
      assert.match(lead.after(), /protected files changed while your command ran: \.agents\/skills\/x\/SKILL\.md/);
      assert.equal(lead.after(), '');
      assert.match(boss.after(), /another session ran a command.*skills\/x/);
      assert.equal(boss.after(), '');
    });

    it('says nothing about other files, or to Boss Man about its own work', () => {
      const lead = session('lead2', 'ROLE: lead-core-data\nShip it.');
      lead.before();
      copy.write('src/a.ts', platform);
      assert.equal(lead.after(), '');
      const boss = session('boss2', platform === 'agy' ? '/bossman' : '<command-name>/bossman</command-name>');
      boss.after();
      boss.before();
      copy.write('.agents/skills/y/SKILL.md', platform);
      assert.equal(boss.after(), '');
    });

    it('comes with the file of its role, once', () => {
      const run1 = session('role', 'ROLE: explorer\nLook.');
      const first = run1.after();
      assert.match(first, /Read `\.agents\/agents\/explorer\/agent\.md` now/);
      assert.equal(run1.after(), '');
    });

    it('is told of a session without a role too', () => {
      const plain = session('plain', 'fix the list');
      plain.before();
      copy.write('.agents/skills/z/SKILL.md', platform);
      assert.match(plain.after(), /protected files changed/);
    });

    it('tells a fault in the settings once', () => {
      const lead = session('lead3', 'ROLE: lead-core-data\nShip it.');
      copy.config((config) => (config.activeProfile = 'norml'));
      assert.match(lead.after(), /"norml" is no profile.*whoever started you/);
      assert.equal(lead.after(), '');
      copy.config(() => {});
    });
  });
}

it('lets no agent schedule an orchestrator or a cap lift into its own session', () => {
  const file = join(copy.root, 'timer.jsonl');
  writeFileSync(file, JSON.stringify({ type: 'user', message: { content: 'ROLE: lead-core-data\nShip it.' } }));
  const status = (tool_name, prompt) =>
    spawnSync(process.execPath, [join(copy.guard, 'claude.mjs')], {
      env: copy.env,
      input: JSON.stringify({ session_id: 't', transcript_path: file, cwd: copy.root, tool_name, tool_input: { prompt } }),
    }).status;
  for (const tool of ['CronCreate', 'ScheduleWakeup']) {
    for (const prompt of ['/bossman resume', '/subbossman #1', '/ignore-context-rule']) assert.equal(status(tool, prompt), 2, prompt);
    assert.equal(status(tool, 'Watchdog check: look at the workers'), 0);
  }
});

it('is switched on in both tools', () => {
  const claude = JSON.parse(readFileSync(new URL('../../.claude/settings.json', import.meta.url), 'utf8')).hooks;
  assert.match(claude.PreToolUse[1].matcher, /CronCreate\|ScheduleWakeup/);
  for (const event of ['PostToolUse', 'PostToolUseFailure']) {
    assert.match(claude[event][0].hooks[0].command, /session-notices\.mjs/);
  }
  const agy = JSON.parse(readFileSync(new URL('../hooks.json', import.meta.url), 'utf8'));
  assert.match(agy['session-notices'].PreInvocation[0].command, /session-notices\.mjs/);
});
