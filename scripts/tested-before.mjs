// Says whether a commit pushed to master was already tested, whole, by the CI run of its pull
// request. Only then CI leaves out the second run of the same tests before the deploy.
// Every fact comes from GitHub. An error, a missing answer or any difference means "no", and
// then everything runs.
// Usage in CI: node scripts/tested-before.mjs (reads GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_API_URL
// and GH_TOKEN; writes `tested=true` or `tested=false` to GITHUB_OUTPUT; always exits 0)
import { appendFileSync } from 'node:fs';

const WORKFLOW = '.github/workflows/ci.yml';
const SHA = /^[0-9a-f]{64}$/;
// The names of the jobs in ci.yml. Another name there means "no" here, so the full run.
const NEEDED_JOBS = [
  'Types, lint, build and the other checks',
  'Real-browser test',
  'Typecheck, lint, test, build',
];
const TEST_PART = /^Tests \(([1-9]\d*)\/([1-9]\d*)\)$/;

class NotProven extends Error {}

function need(condition, why) {
  if (!condition) throw new NotProven(why);
}

/** The whole list of an answer; a list that GitHub cut short proves nothing. */
function wholeList(answer, key) {
  const list = answer?.[key];
  need(
    Array.isArray(list) && answer.total_count === list.length,
    `the list of ${key} is not whole`,
  );
  return list;
}

function checkJobs(jobs) {
  for (const name of NEEDED_JOBS) {
    const found = jobs.filter((job) => job.name === name);
    need(found.length === 1 && found[0].conclusion === 'success', `"${name}" is not green`);
  }
  const parts = jobs.filter((job) => String(job.name).startsWith('Tests'));
  const numbers = parts.map((job) => {
    const [, part, total] = TEST_PART.exec(job.name) ?? [];
    need(Number(total) === parts.length, `"${job.name}" is not one of ${parts.length} parts`);
    need(job.conclusion === 'success', `"${job.name}" is not green`);
    return Number(part);
  });
  need(numbers.length > 0, 'no test part ran');
  const all = new Set(numbers);
  need(
    numbers.every((_, index) => all.has(index + 1)),
    'a test part is missing',
  );
}

async function prove({ repo, sha, api }) {
  need(SHA.test(sha), 'the pushed commit has no full id');
  const commit = await api(`git/commits/${sha}`);
  need(commit?.sha === sha && SHA.test(commit.tree?.sha), 'the pushed commit cannot be read');
  need(commit.parents?.length === 1, 'the pushed commit has not exactly one parent');
  const parent = commit.parents[0].sha;
  need(SHA.test(parent), 'the parent of the pushed commit cannot be read');

  const pulls = await api(`commits/${sha}/pulls?per_page=100`);
  need(Array.isArray(pulls), 'the pull requests of the commit cannot be read');
  const merged = pulls.filter((pull) => pull.merged_at && pull.merge_commit_sha === sha);
  need(merged.length === 1, `${merged.length} merged pull requests made this commit, not one`);
  const [{ number, base, head }] = merged;
  need(Number.isSafeInteger(number), 'the pull request of the commit has no number');
  need(base?.ref === 'master' && base.repo?.full_name === repo, `#${number} is not into master`);
  need(head?.repo?.full_name === repo, `#${number} comes from another repository`);
  need(SHA.test(head.sha), `the newest commit of #${number} cannot be read`);

  // The run of a pull request tests its newest commit merged into the master of that moment. When
  // the newest commit already holds the last master before the merge, it holds every master
  // before that one too, so that merge changed nothing: the run tested the tree of the commit.
  const order = await api(`compare/${parent}...${head.sha}`);
  need(
    order?.status === 'ahead' && order.behind_by === 0 && order.merge_base_commit?.sha === parent,
    `#${number} did not hold the newest master when it was merged`,
  );
  const tested = await api(`git/commits/${head.sha}`);
  need(tested?.sha === head.sha, `the newest commit of #${number} cannot be read`);
  need(tested.tree?.sha === commit.tree.sha, `#${number} tested other files than were pushed`);

  const runs = wholeList(
    await api(`actions/workflows/ci.yml/runs?event=pull_request&head_sha=${head.sha}&per_page=100`),
    'workflow_runs',
  );
  need(
    runs.length > 0 && runs.every((run) => Number.isSafeInteger(run.id)),
    `#${number} has no CI run`,
  );
  const run = runs.reduce((newest, other) => (other.id > newest.id ? other : newest));
  need(
    run.path === WORKFLOW &&
      run.event === 'pull_request' &&
      run.head_sha === head.sha &&
      run.head_repository?.full_name === repo,
    `run ${run.id} is not the CI run of #${number}`,
  );
  need(run.status === 'completed' && run.conclusion === 'success', `run ${run.id} is not green`);
  // A run that was started again may have been red first, from a test that is not steady.
  need(run.run_attempt === 1, `run ${run.id} was started more than once`);
  checkJobs(wholeList(await api(`actions/runs/${run.id}/jobs?filter=latest&per_page=100`), 'jobs'));
  return `run ${run.id} of #${number} tested exactly these files, all green`;
}

/**
 * `api(path)` gets one answer of the GitHub API below `repos/<repo>/` as JSON, and throws when
 * there is none. Never throws itself: `tested` is true only when everything is proven.
 */
export async function testedBefore({ repo, sha, api }) {
  try {
    return { tested: true, why: await prove({ repo, sha, api }) };
  } catch (error) {
    const why = error instanceof NotProven ? error.message : `no usable answer (${error?.message})`;
    return { tested: false, why };
  }
}

if (import.meta.main) {
  const { GITHUB_API_URL, GITHUB_OUTPUT, GITHUB_REPOSITORY, GITHUB_SHA, GH_TOKEN } = process.env;
  const api = async (path) => {
    const answer = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${path}`, {
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${GH_TOKEN}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return answer.json();
  };
  const { tested, why } = await testedBefore({ repo: GITHUB_REPOSITORY, sha: GITHUB_SHA, api });
  console.log(tested ? `Tested before: ${why}.` : `Not proven, so everything runs: ${why}.`);
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `tested=${tested}\n`);
}
