// Tests for tested-before.mjs and the text of ci.yml, run with `node --test scripts`.
// A wrong `true` lets the app go live without the full tests, so every refusal
// changes ONE thing in a world that is proven good.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { testedBefore } from './tested-before.mjs';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));

const hex = (word) => createHash('sha256').update(word).digest('hex');
const REPO = 'samshad/Exospine';
const SHA = hex('pushed');
const PARENT = hex('parent');
const HEAD = hex('head');
const TREE = hex('tree');
const RUN = 1000;
const OLDER = 999;

const GATE = 'Types, lint, build and the other checks';
const BROWSER = 'Real-browser test';
const FINAL = 'Typecheck, lint, test, build';

const commit = (sha, parent, tree = TREE) => ({
  sha,
  node_id: 'C_kwDO',
  url: `https://api.github.com/repos/${REPO}/git/commits/${sha}`,
  message: 'A change',
  author: { name: 'A', date: '2026-12-30T10:00:00Z' },
  tree: { sha: tree, url: 'https://api.github.com/tree' },
  parents: [{ sha: parent, url: 'https://api.github.com/parent' }],
});

const repoRef = (name = REPO) => ({ id: 1, full_name: name, fork: false, private: false });

const pull = (sha = SHA) => ({
  id: 55,
  number: 960,
  state: 'closed',
  title: 'A change',
  merged_at: '2026-12-30T12:00:00Z',
  merge_commit_sha: sha,
  base: { ref: 'master', sha: PARENT, repo: repoRef() },
  head: { ref: 'spec/a-change', sha: HEAD, repo: repoRef() },
});

const run = (id = RUN, changes = {}) => ({
  id,
  name: 'CI',
  run_number: 77,
  path: '.github/workflows/ci.yml',
  event: 'pull_request',
  head_sha: HEAD,
  head_branch: 'spec/a-change',
  head_repository: repoRef(),
  status: 'completed',
  conclusion: 'success',
  run_attempt: 1,
  ...changes,
});

const job = (name, conclusion = 'success') => ({
  id: 3,
  name,
  status: 'completed',
  conclusion,
  steps: [],
});

const partNames = (parts) => Array.from({ length: parts }, (_, i) => `Tests (${i + 1}/${parts})`);

// The gate comes first, so that a lost field of the first job is one that counts.
const jobList = (tests = partNames(6).map((name) => job(name))) => [
  job(GATE),
  job(BROWSER),
  ...tests,
  job(FINAL),
  job('Deploy', 'skipped'),
];

const listed = (jobs) => ({ total_count: jobs.length, jobs });
const runList = (...runs) => ({ total_count: runs.length, workflow_runs: runs });

/** Fresh answers for every call, by the name of the call. */
const world = (sha = SHA) => ({
  pushed: { ...commit(SHA, PARENT), sha },
  head: commit(HEAD, hex('before head')),
  pulls: [pull(sha)],
  compare: {
    status: 'ahead',
    ahead_by: 3,
    behind_by: 0,
    total_commits: 3,
    merge_base_commit: { sha: PARENT, node_id: 'C_x' },
    commits: [],
    files: [],
  },
  runs: runList(run()),
  jobs: listed(jobList()),
});

const CALLS = ['pushed', 'head', 'pulls', 'compare', 'runs', 'jobs'];

const jobsPath = (id) => `actions/runs/${id}/jobs?filter=latest&per_page=100`;

const pathsOf = (sha) => ({
  pushed: `git/commits/${sha}`,
  head: `git/commits/${HEAD}`,
  pulls: `commits/${sha}/pulls?per_page=100`,
  compare: `compare/${PARENT}...${HEAD}`,
  runs: `actions/workflows/ci.yml/runs?event=pull_request&head_sha=${HEAD}&per_page=100`,
  jobs: jobsPath(RUN),
});

/** Answers the exact paths of the contract, and throws for any other. */
function apiOf(answers, sha = SHA, extra = {}) {
  const byPath = new Map(Object.entries(extra));
  for (const [call, path] of Object.entries(pathsOf(sha))) byPath.set(path, answers[call]);
  return async (path) => {
    if (!byPath.has(path)) throw new Error('404 Not Found');
    return structuredClone(byPath.get(path));
  };
}

const judge = (answers, sha = SHA, extra = {}) =>
  testedBefore({ repo: REPO, sha, api: apiOf(answers, sha, extra) });

function assertNo(result) {
  assert.equal(result.tested, false, 'tested must be false');
  assert.equal(typeof result.why, 'string', 'why must be a string');
  assert.ok(result.why.length > 0, 'why must not be empty');
}

async function assertYes(promise) {
  const result = await promise;
  assert.equal(result.tested, true, 'tested must be true');
  assert.equal(typeof result.why, 'string', 'why must be a string');
}

/** Changes one thing in the good world and expects a no. */
function refuses(name, change, extra) {
  it(name, async () => {
    const answers = world();
    change(answers);
    assertNo(await judge(answers, SHA, extra));
  });
}

describe('testedBefore: the good world', () => {
  it('is tested', async () => {
    await assertYes(judge(world()));
  });
});

describe('testedBefore rule 1: the pushed commit', () => {
  const BAD_SHAS = [
    ['short', SHA.slice(0, 12)],
    ['uppercase', SHA.toUpperCase()],
    ['empty', ''],
    ['missing', undefined],
  ];
  for (const [name, sha] of BAD_SHAS) {
    it(`refuses a ${name} sha`, async () => {
      // The whole world speaks of this id, so only its form is wrong.
      const answers = world();
      answers.pushed.sha = sha;
      answers.pulls[0].merge_commit_sha = sha;
      assertNo(await testedBefore({ repo: REPO, sha, api: apiOf(answers, sha) }));
    });
  }

  refuses('refuses an answer for another commit', (w) => (w.pushed.sha = hex('other')));
  refuses('refuses a commit without a tree', (w) => delete w.pushed.tree);
  // Without the tree in both answers, rule 4 has nothing to tell apart.
  refuses('refuses when neither commit has a tree', (w) => {
    delete w.pushed.tree;
    delete w.head.tree;
  });
  refuses('refuses a commit without a parent', (w) => (w.pushed.parents = []));
  refuses('refuses a commit with two parents', (w) =>
    w.pushed.parents.push({ sha: hex('second parent') }),
  );
});

describe('testedBefore rule 2: the pull request', () => {
  const stranger = () => ({ ...pull(hex('other merge')), number: 961 });

  refuses('refuses no pull request', (w) => (w.pulls = []));
  refuses('refuses two that both made the commit', (w) => w.pulls.push({ ...pull(), number: 961 }));
  refuses('refuses one that is not merged', (w) => (w.pulls[0].merged_at = null));
  refuses('refuses another merge commit', (w) => (w.pulls[0].merge_commit_sha = hex('other')));
  refuses('refuses another base branch', (w) => (w.pulls[0].base.ref = 'dev'));
  refuses('refuses another base repository', (w) => {
    w.pulls[0].base.repo.full_name = 'someone/Exospine';
  });
  refuses('refuses a fork', (w) => (w.pulls[0].head.repo.full_name = 'someone/Exospine'));
  refuses('refuses a deleted head repository', (w) => (w.pulls[0].head.repo = null));

  for (const [name, order] of [
    ['before', (good) => [stranger(), good]],
    ['after', (good) => [good, stranger()]],
  ]) {
    it(`takes the good one with another listed ${name} it`, async () => {
      const answers = world();
      answers.pulls = order(answers.pulls[0]);
      await assertYes(judge(answers));
    });
  }
});

describe('testedBefore rules 3 and 4: the head holds the parent and the tree', () => {
  for (const status of ['behind', 'diverged', 'identical']) {
    refuses(`refuses status ${status}`, (w) => (w.compare.status = status));
  }
  refuses('refuses behind_by 1', (w) => (w.compare.behind_by = 1));
  refuses('refuses another merge base', (w) => (w.compare.merge_base_commit.sha = hex('other')));
  refuses('refuses another tree', (w) => (w.head.tree.sha = hex('other tree')));
});

describe('testedBefore rule 5: the run', () => {
  refuses('refuses a list that is not whole', (w) => (w.runs.total_count = 2));
  refuses('refuses an empty list', (w) => (w.runs = { total_count: 0, workflow_runs: [] }));

  const WRONG = [
    ['path', '.github/workflows/other.yml'],
    ['event', 'push'],
    ['head_sha', hex('other head')],
    ['head_repository', repoRef('someone/Exospine')],
    ['head_repository', null],
    ['status', 'in_progress'],
    ['status', 'queued'],
    ['conclusion', 'failure'],
    ['conclusion', 'cancelled'],
    ['conclusion', 'skipped'],
    ['conclusion', 'timed_out'],
    ['conclusion', null],
    ['run_attempt', 2],
  ];
  for (const [field, value] of WRONG) {
    const shown = value?.full_name ?? value;
    refuses(`refuses ${field} ${shown}`, (w) => (w.runs.workflow_runs[0][field] = value));
  }

  // The jobs of the older run are all good, so that picking it would say yes.
  const olderJobs = { [jobsPath(OLDER)]: listed(jobList()) };
  // A script that first drops the bad run and then takes the newest would say yes.
  for (const [field, value] of WRONG) {
    refuses(
      `refuses the newest with ${field} ${value?.full_name ?? value} over a green older one`,
      (w) => (w.runs = runList(run(RUN, { [field]: value }), run(OLDER))),
      olderJobs,
    );
  }

  const NOT_GREEN = [
    ['red', { conclusion: 'failure' }],
    ['cancelled', { conclusion: 'cancelled' }],
    ['still running', { status: 'in_progress', conclusion: null }],
  ];
  const ORDERS = [
    ['first', (newest, older) => [newest, older]],
    ['last', (newest, older) => [older, newest]],
  ];
  for (const [place, order] of ORDERS) {
    for (const [word, changes] of NOT_GREEN) {
      refuses(
        `refuses when the newest, listed ${place}, is ${word} and an older one is green`,
        (w) => (w.runs = runList(...order(run(RUN, changes), run(OLDER)))),
        olderJobs,
      );
    }
    it(`takes a green newest, listed ${place}, over an older red one`, async () => {
      const answers = world();
      answers.runs = runList(...order(run(RUN), run(OLDER, { conclusion: 'failure' })));
      await assertYes(judge(answers));
    });
  }
});

describe('testedBefore rule 6: the jobs', () => {
  const setJobs = (jobs) => (w) => (w.jobs = listed(jobs));
  const good = () => jobList();

  refuses('refuses a list that is not whole', (w) => (w.jobs.total_count += 1));

  for (const name of [GATE, BROWSER, FINAL]) {
    refuses(`refuses without "${name}"`, setJobs(good().filter((j) => j.name !== name)));
    refuses(`refuses "${name}" twice`, setJobs([...good(), job(name)]));
    for (const conclusion of ['failure', 'skipped', 'cancelled', null]) {
      refuses(
        `refuses "${name}" with ${conclusion}`,
        setJobs(good().map((j) => (j.name === name ? job(name, conclusion) : j))),
      );
    }
  }

  for (const parts of [1, 6, 10]) {
    const names = partNames(parts);
    const orders = [names, names.toReversed(), [...names.slice(1), names[0]]];
    for (const [i, order] of orders.entries()) {
      it(`takes ${parts} test parts in order ${i + 1}`, async () => {
        const answers = world();
        answers.jobs = listed(jobList(order.map((name) => job(name))));
        await assertYes(judge(answers));
      });
    }
  }

  const six = () => partNames(6).map((name) => job(name));
  const withPart = (index, conclusion) =>
    six().map((j, i) => (i === index ? job(j.name, conclusion) : j));
  const BAD_PARTS = [
    ['no test part at all', []],
    ['the first part missing', six().toSpliced(0, 1)],
    ['a middle part missing', six().toSpliced(2, 1)],
    ['the last part missing', six().toSpliced(5, 1)],
    ['one part twice', [...six(), job('Tests (3/6)')]],
    ['one part twice in place of another', six().toSpliced(3, 1, job('Tests (3/6)'))],
    ['a red part', withPart(2, 'failure')],
    ['a skipped part', withPart(2, 'skipped')],
    ['a cancelled part', withPart(2, 'cancelled')],
    ['a part without conclusion', withPart(2, null)],
    ['parts with different totals', six().toSpliced(5, 1, job('Tests (6/7)'))],
    ['two whole sets with different totals', [...six(), job('Tests (1/1)')]],
    ['a part 0', [...six(), job('Tests (0/6)')]],
    ['a part above the total', [...six(), job('Tests (7/6)')]],
    ['a skipped unexpanded job', [...six(), job('Tests (${{ matrix.part }})', 'skipped')]],
    ['only a skipped unexpanded job', [job('Tests (${{ matrix.part }}/6)', 'skipped')]],
    ['a skipped job with words for numbers', [...six(), job('Tests (a/b)', 'skipped')]],
  ];
  for (const [name, tests] of BAD_PARTS) refuses(`refuses ${name}`, setJobs(jobList(tests)));

  it('does not mind a red job of another name', async () => {
    const answers = world();
    answers.jobs = listed([...jobList(), job('Preview comment', 'failure')]);
    await assertYes(judge(answers));
  });
});

/** Sets (or with `gone`, deletes) the value at a dotted path such as `head.repo.full_name`. */
function edit(target, dotted, gone) {
  const keys = dotted.split('.');
  const last = keys.pop();
  const holder = keys.reduce((at, key) => at[key], target);
  assert.ok(Object.hasOwn(holder, last), `the good world has no ${dotted}`);
  if (gone) delete holder[last];
  else holder[last] = null;
}

describe('testedBefore rule 7: a bad answer to one call', () => {
  const BAD = [
    ['null', null],
    ['undefined', undefined],
    ["''", ''],
    ['a string', 'Not Found'],
    ['{}', {}],
    ['[]', []],
    ['a number', 7],
  ];
  for (const call of CALLS) {
    const failing = (fail) => {
      const good = apiOf(world());
      const bad = pathsOf(SHA)[call];
      return (path) => (path === bad ? fail() : good(path));
    };
    const ask = async (fail) =>
      assertNo(await testedBefore({ repo: REPO, sha: SHA, api: failing(fail) }));

    it(`refuses when ${call} throws at once`, () =>
      ask(() => {
        throw new Error('boom');
      }));
    it(`refuses when ${call} rejects`, () => ask(() => Promise.reject(new Error('boom'))));
    for (const [name, answer] of BAD) {
      refuses(`refuses when ${call} is ${name}`, (w) => (w[call] = structuredClone(answer)));
    }
  }

  // The rules do not judge the parents of the newest commit of the pull request.
  const FIELDS = {
    pushed: ['sha', 'tree', 'tree.sha', 'parents', 'parents.0.sha'],
    head: ['sha', 'tree', 'tree.sha'],
    pulls: [
      '0.number',
      '0.merged_at',
      '0.merge_commit_sha',
      '0.base',
      '0.base.ref',
      '0.base.repo',
      '0.base.repo.full_name',
      '0.head',
      '0.head.sha',
      '0.head.repo',
      '0.head.repo.full_name',
    ],
    compare: ['status', 'behind_by', 'merge_base_commit', 'merge_base_commit.sha'],
    runs: [
      'total_count',
      'workflow_runs',
      ...[
        'id',
        'path',
        'event',
        'head_sha',
        'head_repository',
        'head_repository.full_name',
        'status',
        'conclusion',
        'run_attempt',
      ].map((field) => `workflow_runs.0.${field}`),
    ],
    jobs: ['total_count', 'jobs', 'jobs.0.name', 'jobs.0.conclusion'],
  };
  for (const [call, fields] of Object.entries(FIELDS)) {
    for (const field of fields) {
      refuses(`refuses when ${call} lacks ${field}`, (w) => edit(w[call], field, true));
      refuses(`refuses when ${call} has null ${field}`, (w) => edit(w[call], field, false));
    }
  }
});

describe('testedBefore: it never rejects', () => {
  const api = () => apiOf(world());
  const INPUTS = [
    ['api is missing', () => ({ repo: REPO, sha: SHA })],
    ['api is no function', () => ({ repo: REPO, sha: SHA, api: 'x' })],
    ['repo is missing', () => ({ sha: SHA, api: api() })],
    ['repo is empty', () => ({ repo: '', sha: SHA, api: api() })],
    ['repo is null', () => ({ repo: null, sha: SHA, api: api() })],
    ['repo is a number', () => ({ repo: 42, sha: SHA, api: api() })],
    ['repo has no slash', () => ({ repo: 'Exospine', sha: SHA, api: api() })],
    ['everything is missing', () => ({})],
  ];
  for (const [name, input] of INPUTS) {
    it(`says no when ${name}`, async () => {
      assertNo(await testedBefore(input()));
    });
  }
});

const TOKEN = 'made-up-token-123';

/** A small GitHub on 127.0.0.1; `reply(path)` gives [status, body text]. */
async function serve(reply) {
  const seen = [];
  const server = createServer((request, response) => {
    seen.push(request.headers.authorization ?? '');
    const prefix = `/repos/${REPO}/`;
    const [status, body] = request.url.startsWith(prefix)
      ? reply(request.url.slice(prefix.length))
      : [404, '{"message":"Not Found"}'];
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const close = () => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  };
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close };
}

const answering = (answers) => {
  const byPath = new Map(Object.entries(pathsOf(SHA)).map(([call, p]) => [p, answers[call]]));
  return (path) =>
    byPath.has(path) ? [200, JSON.stringify(byPath.get(path))] : [404, '{"message":"Not Found"}'];
};

/** Runs the script as CI does, with an environment of its own. */
async function program(url) {
  const folder = mkdtempSync(join(tmpdir(), 'exospine-tested-'));
  const output = join(folder, 'output');
  writeFileSync(output, 'other=1\n');
  try {
    const child = spawn(process.execPath, [join(SCRIPTS, 'tested-before.mjs')], {
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        GITHUB_REPOSITORY: REPO,
        GITHUB_SHA: SHA,
        GITHUB_API_URL: url,
        GH_TOKEN: TOKEN,
        GITHUB_OUTPUT: output,
      },
      stdio: 'ignore',
      timeout: 60000,
    });
    const code = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', resolve);
    });
    return { code, output: readFileSync(output, 'utf8') };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe('tested-before as a program', () => {
  async function against(reply) {
    const server = await serve(reply);
    try {
      return { ...(await program(server.url)), seen: server.seen };
    } finally {
      await server.close();
    }
  }
  const assertLine = ({ code, output }, value) => {
    assert.equal(code, 0, 'exit code');
    assert.equal(output, `other=1\ntested=${value}\n`);
  };

  it('appends tested=true for the good world, and sends the token', async () => {
    const result = await against(answering(world()));
    assertLine(result, true);
    assert.ok(result.seen.length > 0, 'no request reached the server');
    for (const header of result.seen) assert.ok(header.includes(TOKEN), 'token not sent');
  });

  it('appends tested=false for a refusal', async () => {
    const answers = world();
    answers.head.tree.sha = hex('other tree');
    assertLine(await against(answering(answers)), false);
  });

  it('appends tested=false on a 500', async () => {
    assertLine(await against(() => [500, '{"message":"Server Error"}']), false);
  });

  it('appends tested=false on a body that is not JSON', async () => {
    assertLine(await against(() => [200, '<html>not json</html>']), false);
  });

  it('appends tested=false when nothing listens', async () => {
    const server = await serve(() => [200, '{}']);
    await server.close();
    assertLine(await program(server.url), false);
  });
});

// ---- ci.yml, read as text ----

const workflow = () => readFileSync(join(SCRIPTS, '..', '.github', 'workflows', 'ci.yml'), 'utf8');

/** A line without its end comment: a `#` after a space, outside quotes. */
function uncomment(line) {
  let quote = '';
  for (let i = 0; i < line.length; i += 1) {
    if (quote) {
      if (line[i] === quote) quote = '';
    } else if (line[i] === "'" || line[i] === '"') quote = line[i];
    else if (line[i] === '#' && /\s/.test(line[i - 1] ?? '')) return line.slice(0, i);
  }
  return line;
}

/** The lines of a text without its comments. */
const code = (text) =>
  text
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line))
    .map(uncomment);

/** The lines of one job: from its key at two spaces up to the next such key. */
function jobBlock(text, key) {
  const lines = code(text);
  const jobs = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  const start = lines.findIndex((line, i) => i > jobs && line.trimEnd() === `  ${key}:`);
  assert.ok(jobs >= 0 && start >= 0, `job ${key} not found`);
  const end = lines.findIndex((line, i) => i > start && /^( {0,2})\S/.test(line));
  return lines.slice(start + 1, end < 0 ? lines.length : end);
}

const jobKeys = (text) =>
  code(text)
    .slice(code(text).findIndex((line) => /^jobs:\s*$/.test(line)) + 1)
    .map((line) => /^ {2}([\w-]+):\s*$/.exec(line)?.[1])
    .filter(Boolean);

/** The `needs` of a job, in any of the YAML forms of a list. */
function needsOf(block) {
  const start = block.findIndex((line) => /^ {4}needs:/.test(line));
  if (start < 0) return [];
  const words = [block[start].replace(/^ {4}needs:/, '')];
  for (const line of block.slice(start + 1)) {
    if (!/^ {5}|^ {4}-/.test(line)) break;
    words.push(line);
  }
  return words.join(' ').match(/[A-Za-z_][\w-]*/g) ?? [];
}

const nameOf = (block) =>
  block
    .map((line) => /^ {4}name:\s*(.*?)\s*$/.exec(line)?.[1])
    .find(Boolean)
    ?.replace(/^(['"])(.*)\1$/, '$2');

/** The steps of all jobs, each as one text. */
function stepsOf(text) {
  const steps = [];
  let step = null;
  let inSteps = false;
  for (const line of code(text)) {
    if (/^ {0,4}\S/.test(line)) [step, inSteps] = [null, /^ {4}steps:/.test(line)];
    else if (inSteps && /^ {6}- /.test(line)) steps.push((step = []));
    step?.push(line);
  }
  return steps.map((lines) => lines.join('\n'));
}

/** Reads of an output `tested` that are not compared with 'true'. */
const looseReads = (text) =>
  code(text)
    // The line that hands the output of a step on to the job is no decision.
    .filter(
      (line) => !/^\s+tested:\s*\$\{\{\s*steps\.[\w-]+\.outputs\.tested\s*\}\}\s*$/.test(line),
    )
    .filter((line) =>
      /outputs(?:\.tested\b|\[\s*['"]tested['"]\s*\])(?!\s*[!=]=\s*'true')/.test(line),
    );

const onPushOnly = (text) => {
  const found = /^\s*(?:- )?if:(.*)$/m.exec(text)?.[1] ?? '';
  const widened = found.includes('||') || /!\s*\(/.test(found);
  return /github\.event_name\s*==\s*'push'/.test(found) && !widened;
};

describe('the small reader of ci.yml', () => {
  const MADE_UP = [
    'on: push',
    'jobs:',
    '  first:',
    '    name: One',
    '    needs: [a, b-c]',
    '    steps:',
    '      - name: x',
    "        if: github.event_name == 'push'",
    '        run: node x.mjs',
    '      - run: echo',
    '  # second:',
    '  second:',
    "    name: 'Two'",
    '    needs:',
    '      - a',
    '    # - hidden',
    '      - b',
    '    if: x',
    '  third:',
    '    needs: a',
  ].join('\r\n');

  it('cuts out one job and reads each form of needs', () => {
    assert.deepEqual(needsOf(jobBlock(MADE_UP, 'first')), ['a', 'b-c']);
    assert.deepEqual(needsOf(jobBlock(MADE_UP, 'second')), ['a', 'b']);
    assert.deepEqual(needsOf(jobBlock(MADE_UP, 'third')), ['a']);
    assert.equal(nameOf(jobBlock(MADE_UP, 'second')), 'Two');
    assert.deepEqual(jobKeys(MADE_UP), ['first', 'second', 'third']);
  });

  it('cuts an end comment, and keeps a "#" in quotes', () => {
    assert.deepEqual(code('needs: [a] # b'), ['needs: [a] ']);
    assert.deepEqual(code(`name: "Two # three" # four`), ['name: "Two # three" ']);
    assert.deepEqual(code("if: x == ' #' && y#z"), ["if: x == ' #' && y#z"]);
    assert.equal(onPushOnly(code("  - if: always() # github.event_name == 'push'")[0]), false);
  });

  it('fails on a job that is not there', () => {
    assert.throws(() => jobBlock(MADE_UP, 'deploy'), /not found/);
  });

  it('cuts out steps, and sees a loose read and an unguarded step', () => {
    assert.equal(stepsOf(MADE_UP).length, 2);
    assert.equal(onPushOnly(stepsOf(MADE_UP)[0]), true);
    assert.equal(onPushOnly(stepsOf(MADE_UP)[1]), false);
    assert.equal(onPushOnly("  - if: github.event_name == 'push' || true"), false);
    assert.equal(looseReads("    if: needs.a.outputs.tested != 'true'").length, 0);
    assert.equal(looseReads('    if: needs.a.outputs.tested').length, 1);
    assert.equal(looseReads("    if: needs.a.outputs['tested']").length, 1);
    assert.equal(onPushOnly("  - if: ${{ !(github.event_name == 'push') }}"), false);
    assert.equal(looseReads("    if: needs.a.outputs.tested != 'false'").length, 1);
    assert.equal(looseReads('      tested: ${{ steps.t.outputs.tested }}').length, 0);
  });
});

describe('ci.yml', () => {
  it("reads `tested` only as == 'true' or != 'true'", () => {
    const text = workflow();
    assert.ok(code(text).join('\n').includes('outputs.tested'), '`tested` is never read');
    assert.equal(looseReads(text).length, 0, 'a loose read of `tested`');
  });

  it('sets `tested` only on a push', () => {
    const steps = stepsOf(workflow()).filter((s) => /node\s+scripts\/tested-before\.mjs/.test(s));
    assert.ok(steps.length > 0, 'no step runs tested-before.mjs');
    for (const step of steps) assert.ok(onPushOnly(step), 'the step is not for a push only');
  });

  it('hands on `tested` only from the step that runs the script', () => {
    const text = workflow();
    const ids = stepsOf(text)
      .filter((step) => /node\s+scripts\/tested-before\.mjs/.test(step))
      .map((step) => /^\s*(?:- )?id:\s*([\w-]+)\s*$/m.exec(step)?.[1]);
    for (const line of code(text).filter((l) => /(^|[\s{,])tested:/.test(l))) {
      const id = /^\s*tested:\s*\$\{\{\s*steps\.([\w-]+)\.outputs\.tested\s*\}\}\s*$/.exec(
        line,
      )?.[1];
      assert.ok(id && ids.includes(id), 'a `tested:` line is not the output of that step');
    }
    const writes = code(text).filter((line) => line.includes('tested='));
    assert.equal(writes.length, 0, 'a line writes `tested=` itself');
  });

  it('names its jobs as the script looks for them', () => {
    const text = workflow();
    const names = jobKeys(text).map((key) => nameOf(jobBlock(text, key)));
    for (const wanted of [GATE, BROWSER, FINAL]) {
      assert.equal(names.filter((name) => name === wanted).length, 1, `one job named ${wanted}`);
    }
    const parts = names.filter((name) => /^Tests \(.*\$\{\{.*\)$/.test(name ?? ''));
    assert.equal(parts.length, 1, 'one job named Tests (<part>/<parts>)');
  });

  it('lets `deploy` run only after runner, light and tests passed', () => {
    const block = jobBlock(workflow(), 'deploy');
    for (const need of ['runner', 'light', 'tests']) {
      assert.ok(needsOf(block).includes(need), `deploy does not need ${need}`);
    }
    assert.doesNotMatch(block.join('\n'), /always\s*\(|!\s*cancelled\s*\(/, 'deploy forces itself');
  });

  it('lets `check` wait for every job', () => {
    const needs = needsOf(jobBlock(workflow(), 'check'));
    for (const need of ['runner', 'light', 'tests', 'browser', 'stress']) {
      assert.ok(needs.includes(need), `check does not need ${need}`);
    }
  });
});
