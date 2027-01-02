// Tests for who may start whom, on every tool.
// Run on dev with: node --test .agents/guard/chain-of-command.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { capacityWarning, startRefusal } from './capacity.mjs';
import { startsIn, subBossManStarts } from './starts.mjs';
import { testCopy } from './test-copy.mjs';

const copy = testCopy();
copy.config((config) => {
  config.activeProfile = 'normal';
  Object.assign(config.profiles.normal, { maxConcurrentLeads: 3, maxLeadsPerSubBossman: 2, maxTotalWorkers: 5 });
});
copy.order('one', 1);
copy.order('x', 2, 'HANDOFF READY');
const dir = mkdtempSync(join(tmpdir(), 'chain-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const ORCA = 'You are a worker started by Orca, the multi-agent IDE you are running in.';
const PLATFORMS = {
  claude: {
    user: (text) => ({ type: 'user', message: { content: text } }),
    command: (name) => PLATFORMS.claude.user(`<command-name>/${name}</command-name>`),
    brief: (text) => PLATFORMS.claude.user([{ type: 'tool_result', content: text }]),
    shell: (file, command) => ({
      transcript_path: file,
      cwd: dir,
      tool_name: 'Bash',
      tool_input: { command },
    }),
    helper: (file) => ({ transcript_path: file, tool_name: 'Agent', tool_input: { prompt: 'look' } }),
    inSubagent: { agent_id: 'a1' },
  },
  agy: {
    user: (text) => ({
      type: 'USER_INPUT',
      source: 'USER_EXPLICIT',
      content: `<USER_REQUEST>\n${text}\n</USER_REQUEST>`,
    }),
    command: (name) => PLATFORMS.agy.user(`/${name}`),
    brief: (text) => ({ type: 'RUN_COMMAND', source: 'MODEL', content: text }),
    shell: (file, command) => PLATFORMS.agy.call(file, 'run_command', { CommandLine: command, Cwd: dir }),
    helper: (file) => PLATFORMS.agy.call(file, 'invoke_subagent', { Prompt: 'look' }),
    call: (file, name, args) => ({
      conversationId: 'c1',
      rootConversationId: 'c1',
      transcriptPath: file,
      toolCall: { name, args },
    }),
    inSubagent: { conversationId: 'sub' },
  },
};

writeFileSync(join(dir, 'lead.md'), 'ROLE: lead-core-data\nShip it.');
writeFileSync(join(dir, 'worker.md'), '\uFEFFROLE: implementer\nYou report to lead-core-data.');
writeFileSync(join(dir, 'none.md'), 'Do the work.');

const START = 'orca orchestration worker-start --agent claude';
const LAUNCH = {
  bossMan: ['orca agent launch --agent claude --prompt "/bossman resume"', 'claude "/bossman resume"'],
  subBossMan: ['orca agent launch --agent claude --prompt "/subbossman resume x"', 'agy -i "/subbossman #1"'],
  lead: [
    `${START} --spec-file lead.md`,
    `cd x && ${START} --spec-file "${join(dir, 'lead.md')}" --json`,
    `${START} --spec "ROLE: lead-architect\nPlan; then report." --task-title T`,
    'orca orchestration task-create --spec-file=lead.md',
    'orca agent launch --agent claude --prompt "ROLE: lead-architect"',
    `orca terminal create --title X --command "claude 'ROLE: lead-frontend-ux'"`,
  ],
  worker: [
    `${START} --spec-file worker.md`,
    `${START} --spec 'ROLE: explorer'`,
    'orca terminal split --command "claude \'ROLE: explorer\'"',
    'npm exec claude -- -p "ROLE: explorer"',
    'env -u CLAUDECODE claude -p "ROLE: explorer"',
    'Start-Process -WindowStyle Hidden -FilePath claude -ArgumentList "ROLE: explorer"',
    `& "C:\\Program Files\\Orca\\orca.exe" orchestration worker-start --agent claude --spec-file worker.md`,
    'agy -i "ROLE: specialist"',
    'orca --environment local agent launch --agent claude --prompt "ROLE: test-writer"',
    "bash -c \"claude -p 'ROLE: explorer'\"",
    `cd "${dir}" && ${START} --spec-file worker.md`,
  ],
};
const MAY = {
  bossMan: ['bossMan', 'subBossMan', 'lead'],
  subBossMan: ['lead'],
  lead: ['worker'],
  explorer: [],
  worker: [],
  'worker without a role line': [],
};

for (const [platform, as] of Object.entries(PLATFORMS)) {
  const briefed = (name) => [as.user(ORCA), as.brief(`x\n=== TASK ===\n${name}\nGo.`)];
  const save = (name, rows) => {
    const file = join(dir, `${platform}-${name.replaceAll(' ', '-')}.jsonl`);
    writeFileSync(file, rows.map((row) => JSON.stringify(row)).join('\n'));
    return file;
  };
  const session = {
    bossMan: save('boss', [as.command('bossman')]),
    subBossMan: save('sub', [as.command('subbossman')]),
    lead: save('lead', briefed('ROLE: lead-core-data')),
    explorer: save('explorer', briefed('ROLE: explorer')),
    worker: save('worker', briefed('ROLE: implementer')),
    'worker without a role line': save('bare', briefed('Please help')),
  };
  const owner = save('owner', [as.user('hello')]);

  /** The reason for a refusal, or null. */
  const refused = (payload) => {
    const script = join(copy.guard, `${platform}.mjs`);
    const run = spawnSync(process.execPath, [script], { env: copy.env, input: JSON.stringify(payload), encoding: 'utf8' });
    if (platform === 'claude') return run.status === 2 ? run.stderr : null;
    return JSON.parse(run.stdout).reason ?? null;
  };

  describe(`who may start whom in ${platform}`, () => {
    for (const [who, file] of Object.entries(session)) {
      it(`${who}: ${MAY[who].join(', ') || 'nobody'}`, () => {
        for (const [target, commands] of Object.entries(LAUNCH)) {
          for (const command of commands) {
            const reason = refused(as.shell(file, command));
            if (MAY[who].includes(target)) assert.equal(reason, null, command);
            else assert.match(reason ?? '', /Lock:/, command);
          }
        }
      });
    }

    it('needs a role line in every brief, and the file must exist', () => {
      for (const who of ['bossMan', 'subBossMan', 'lead']) {
        for (const command of [`${START} --spec-file none.md`, `${START} --spec-file gone.md`, `${START} --spec "Go"`]) {
          assert.match(refused(as.shell(session[who], command)) ?? '', /names no known role/, command);
        }
      }
    });

    it('lets those above a Worker use a task that was checked before', () => {
      assert.equal(refused(as.shell(session.lead, `${START} --task t1`)), null);
      assert.match(refused(as.shell(session.worker, `${START} --task t1`)) ?? '', /Chain of Command/);
    });

    it('lets Boss Man open a tab that is outside the tree', () => {
      const openbot = 'orca terminal create --title OPENBOT --command "claude"';
      assert.equal(refused(as.shell(session.bossMan, openbot)), null);
      assert.match(refused(as.shell(session.lead, openbot)) ?? '', /names no known role/);
      for (const other of [
        'orca agent launch --agent claude --prompt "Fix the loans bug"',
        'orca terminal create --title HELPER --command "claude"',
        'orca terminal create --command "claude"',
        'orca terminal send --terminal t --text "claude" --enter',
      ]) {
        assert.match(refused(as.shell(session.bossMan, other)) ?? '', /names no known role/, other);
      }
    });

    it('counts a helper agent as a worker: only a Lead and the Owner may use one', () => {
      for (const who of ['bossMan', 'subBossMan', 'worker', 'explorer']) {
        assert.match(refused(as.helper(session[who])) ?? '', /Chain of Command/, who);
      }
      for (const file of [session.lead, owner]) assert.equal(refused(as.helper(file)), null);
      const inside = { ...as.shell(session.lead, LAUNCH.worker[0]), ...as.inSubagent };
      assert.match(refused(inside), /helper agents start no other agent/);
    });

    it('never limits a session the Owner opened, beyond the Start Lock', () => {
      for (const command of [...LAUNCH.lead, ...LAUNCH.worker, `${START} --spec "Go"`]) {
        assert.equal(refused(as.shell(owner, command)), null, command);
      }
      assert.match(refused(as.shell(owner, LAUNCH.subBossMan[0])) ?? '', /Start Lock/);
    });

    it('starts no agent inside a worktree', () => {
      for (const command of [
        `${START} --spec-file worker.md --worktree path:E:/repo/.worktrees/a`,
        `${START} --spec-file worker.md --worktree new-child`,
        `cd .worktrees/a && ${START} --spec "ROLE: explorer"`,
        'cd .worktrees/a && claude -p "ROLE: explorer"',
        'orca worktree create --name x --agent claude --prompt "ROLE: explorer"',
      ]) {
        assert.match(refused(as.shell(session.lead, command)) ?? '', /Start Folder Lock/, command);
        assert.equal(refused(as.shell(owner, command)), null, command);
      }
      const main = `cd .worktrees/a && git status; cd ../.. && ${START} --spec "ROLE: explorer" --worktree path:E:/repo`;
      assert.equal(refused(as.shell(session.lead, main)), null);
    });

    it('refuses a start when the profile is full', () => {
      copy.live(Array.from({ length: 9 }, (_, i) => ({ role: i < 4 ? 'lead' : 'worker', startedBy: 't' })));
      assert.match(refused(as.shell(session.lead, LAUNCH.worker[0])) ?? '', /allows 5 Workers/);
      assert.match(refused(as.shell(session.bossMan, LAUNCH.lead[0])) ?? '', /allows 3 Leads/);
      copy.live([]);
    });

    it('lets nobody pass on the command that lifts a cap', () => {
      for (const file of [...Object.values(session), owner]) {
        for (const command of [
          'orca terminal send --terminal t --text "/ignore-context-rule" --enter',
          'orca agent launch --agent claude --prompt "/ignore-context-rule"',
        ]) {
          assert.match(refused(as.shell(file, command)) ?? '', /Lock:/, command);
        }
      }
      assert.equal(refused(as.shell(session.lead, 'grep -rn "/ignore-context-rule" docs')), null);
    });

    it('leaves the normal work of a Worker alone', () => {
      for (const command of [
        'orca orchestration worker-done --body "the lead may run orca orchestration worker-start"',
        'orca orchestration ask --question "split it?"',
        'git commit -m "fix; claude reads it (agy too)"',
        'git commit -m "Docs: say why git stash and --no-verify are blocked"',
        'orca orchestration send --type worker_done --body "I ran git stash by mistake; then rm x* and cd y"',
        'orca terminal send --terminal t --text "Claude - please read .tmp/x.md"',
        'git rm src/features/old/*.ts',
        'grep -rn "orca agent launch" docs',
        'orca terminal create --title "DEV SERVER" --command "npm run dev"',
        'orca worktree create --name x',
        'orca orchestration worker-start --help',
        'claude --version',
        'ls .claude; cat .claude/settings.json',
      ]) {
        assert.equal(refused(as.shell(session.worker, command)), null, command);
      }
    });
  });
}

describe('the room in a profile', () => {
  const config = { activeProfile: 'a', profiles: { a: { maxConcurrentLeads: 2, maxTotalWorkers: 4, maxWorkersPerLead: { coreData: 2 } } } };
  const lead = { role: 'lead', name: 'lead-core-data', tab: 't1' };
  const worker = (startedBy, role = 'worker') => ({ role, startedBy });
  it('counts the workers of one Lead and of all', () => {
    assert.equal(capacityWarning(lead, [worker('t1'), worker('t1', 'explorer'), worker('t2')], config), null);
    assert.match(capacityWarning(lead, Array(3).fill(worker('t1')), config), /3 run now, but `maxWorkersPerLead.coreData`.* is 2/);
    assert.match(capacityWarning(lead, ['a', 'b', 'c', 'd', 'e'].map((tab) => worker(tab)), config), /maxTotalWorkers/);
  });
  it('counts Leads for both Boss Men, and null is no limit', () => {
    const three = [...Array(3).fill(worker('t', 'lead')), worker('t')];
    for (const role of ['bossMan', 'subBossMan']) assert.match(capacityWarning({ role }, three, config), /maxConcurrentLeads/);
    const open = { activeProfile: 'a', profiles: { a: { maxConcurrentLeads: null } } };
    assert.equal(capacityWarning({ role: 'bossMan' }, three, open), null);
  });
});

describe('the Leads of one Sub Boss Man', () => {
  const leads = (...tabs) => tabs.map((startedBy) => ({ role: 'lead', startedBy }));
  const capped = (maxLeadsPerSubBossman) => ({ activeProfile: 'a', profiles: { a: { maxLeadsPerSubBossman, maxConcurrentLeads: null } } });
  const refusal = (tabs, count, live, max = 2) => startRefusal({ role: 'subBossMan', tabs }, count, () => live, capped(max));
  it('stops at the cap and leaves out those of others', () => {
    assert.equal(refusal(['t1'], 1, leads('t1', 't2', 't2')), null);
    assert.match(refusal(['t1'], 1, leads('t1', 't1')), /2 run now and this starts 1 more/);
    assert.match(refusal(['t1'], 2, leads('t1')), /starts 2 more/);
    assert.equal(refusal(['t1'], 1, [...leads('t1'), { role: 'worker', startedBy: 't1' }]), null);
    assert.match(refusal(['new', 't1'], 1, leads('t1', 'new')), /2 run now/, 'also those it took over');
    assert.match(refusal([], 1, leads('t2', 't3')), /2 run now/, 'all of them without a tab');
    assert.match(refusal(['t1'], 1, [], 0), /allows 0 Leads/);
  });
  it('refuses when it cannot count, and null is no cap', () => {
    const silent = () => {
      throw new Error('no answer');
    };
    assert.match(startRefusal({ role: 'subBossMan', tabs: ['t1'] }, 1, silent, capped(2)), /does not say/);
    assert.match(startRefusal({ role: 'subBossMan', tabs: ['t1'] }, 1, silent, capped(undefined)), /cannot be read/);
    assert.equal(startRefusal({ role: 'subBossMan', tabs: ['t1'] }, 1, silent, capped(null)), null);
  });
  for (const [platform, as] of Object.entries(PLATFORMS)) {
    it(`is refused before the start in ${platform}, for a Sub Boss Man only`, () => {
      const env = { ...copy.env, ORCA_TERMINAL_HANDLE: 'term_new' };
      const reason = (who, command) => {
        const file = join(dir, `${platform}-${who}.jsonl`);
        const run = spawnSync(process.execPath, [join(copy.guard, `${platform}.mjs`)], { env, input: JSON.stringify(as.shell(file, command)), encoding: 'utf8' });
        return platform === 'claude' ? run.stderr : (JSON.parse(run.stdout).reason ?? '');
      };
      const start = `${START} --spec "ROLE: lead-architect"`;
      copy.write('.tmp/sub-boss-man/x/state.md', 'Status: RUNNING\nTabs: term_old, term_new\n');
      copy.live(leads('term_old', 'term_new'));
      assert.match(reason('sub', start), /Cap Lock/);
      assert.match(reason('sub', `${START} --task task_1`), /Cap Lock/);
      assert.equal(reason('sub', 'orca orchestration task-create --spec-file=lead.md'), '');
      assert.equal(reason('sub', 'git status'), '');
      assert.equal(reason('boss', start), '');
      copy.live(leads('term_old', 'term_other'));
      assert.equal(reason('sub', start), '');
      copy.live([]);
      copy.order('x', 2, 'HANDOFF READY');
    });
  }
});

describe('the notice after a start', () => {
  const told = (file, command) => {
    const input = JSON.stringify({ session_id: 'room', transcript_path: file, tool_name: 'Bash', tool_input: { command } });
    return spawnSync(process.execPath, [join(copy.hooks, 'session-notices.mjs')], { input, env: copy.env, encoding: 'utf8' }).stdout;
  };
  it('warns when more run than the profile allows', () => {
    const file = join(dir, 'room.jsonl');
    writeFileSync(file, JSON.stringify(PLATFORMS.claude.command('bossman')));
    const start = `${START} --spec "ROLE: lead-architect"`;
    copy.live(Array.from({ length: 4 }, () => ({ role: 'lead', startedBy: 't' })));
    assert.match(told(file, start), /4 run now, but `maxConcurrentLeads`/);
    assert.equal(told(file, 'git status'), '');
    copy.live([]);
    assert.equal(told(file, start), '');
  });
});

describe('reading which Sub Boss Man a command starts', () => {
  it('finds the issue or the slug', () => {
    for (const [command, expected] of [
      ['claude "/subbossman #12"', { issue: '12' }],
      ['orca agent launch --agent claude --prompt="/subbossman 12 and go"', { issue: '12' }],
      ['orca terminal create --command "claude \'/subbossman resume tax-export\'"', { slug: 'tax-export' }],
      ['P="/subbossman #3"; claude "$P"', { issue: '3' }],
      ['claude "/subbossman"', { issue: undefined }],
    ]) {
      assert.deepEqual(subBossManStarts(command), [expected], command);
    }
    assert.deepEqual(subBossManStarts('claude "/bossman resume"'), []);
  });
});

describe('reading the starts in one command', () => {
  it('finds each of them', () => {
    const command = `${START} --spec 'ROLE: explorer' ; ${START} --spec "ROLE: lead-architect"`;
    assert.deepEqual(startsIn(command).map(({ role }) => role), ['explorer', 'lead']);
  });
  it('finds one inside a block, an assignment or behind another program', () => {
    for (const command of [
      `if ($LASTEXITCODE -eq 0) { ${START} --spec 'ROLE: explorer' }`,
      `$started = ${START} --spec 'ROLE: explorer'`,
      `id=$(${START} --spec 'ROLE: explorer')`,
      `for i in 1; do ${START} --spec 'ROLE: explorer'; done`,
      "timeout 60 agy -p 'ROLE: explorer'",
    ]) {
      assert.deepEqual(startsIn(command).map(({ role }) => role), ['explorer'], command);
    }
  });
  it('follows a line that continues', () => {
    assert.deepEqual(startsIn(`${START} \\\n  --spec 'ROLE: explorer'`).map(({ role }) => role), ['explorer']);
    assert.deepEqual(startsIn(`${START} \`\n  --spec 'ROLE: explorer'`).map(({ role }) => role), ['explorer']);
  });
});
