// May Boss Man start this Sub Boss Man? Each one has a folder `.tmp/sub-boss-man/<slug>/` with
//   order.md   written by Boss Man before the start: `Issue: #12` and `Owner's words: ...`
//   started    written by the guard when it allows the start, until there is a state
//   state.md   written by the Sub Boss Man: line 1 is `Status: RUNNING`, ... or `Status: DONE`
// A program cannot know what the Owner said. It can ask for the order in writing, and count.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FOLDER = fileURLToPath(new URL('../../.tmp/sub-boss-man', import.meta.url));

function read(...path) {
  try {
    return readFileSync(join(...path), 'utf8');
  } catch {
    return null;
  }
}

/** Every Sub Boss Man on file: `issue` only with a complete order, `status` null before its first state. */
export function subBossMen(folder = FOLDER) {
  let slugs = [];
  try {
    slugs = readdirSync(folder);
  } catch {
    // None yet.
  }
  return slugs.map((slug) => {
    const order = read(folder, slug, 'order.md') ?? '';
    const state = read(folder, slug, 'state.md');
    const isOrdered = /^Owner's words:[ \t]*\S/m.test(order);
    return {
      slug,
      issue: isOrdered ? (order.match(/^Issue:[ \t]*#?(\d+)/m)?.[1] ?? null) : null,
      isStarted: read(folder, slug, 'started') !== null,
      status: state === null ? null : (state.match(/^\uFEFF?Status:[ \t]*(.+)/)?.[1].trim() ?? 'UNKNOWN'),
    };
  });
}

const isDone = ({ status }) => /^DONE\b/i.test(status ?? '');

function resumeRefusal(slug, known) {
  const one = known.find((each) => each.slug === slug);
  if (!one?.status) return `there is no \`.tmp/sub-boss-man/${slug}/state.md\` to resume from. If it ended before it wrote one, start it again with \`/subbossman #<issue>\`.`;
  return isDone(one) ? `"${slug}" is DONE, so there is nothing to resume.` : null;
}

/** Why this start is refused, or null. `start` is `{ slug }` for a resume, `{ issue }` for a new one. */
export function subBossManRefusal(start, config, known = subBossMen()) {
  // Work that was ordered goes on, whatever the profile says by now.
  if (start.slug) return resumeRefusal(start.slug, known);
  const max = config.profiles?.[config.activeProfile]?.maxSubBossMen;
  if (max !== null && typeof max !== 'number') {
    return '`maxSubBossMen` of the active profile cannot be read in `.agents/workflow.config.json`. Tell the Owner.';
  }
  if (max === 0) {
    return (
      `the active profile "${config.activeProfile}" allows no Sub Boss Man (\`maxSubBossMen\` is 0). ` +
      'Do the work with Leads, or ask the Owner which profile to use.'
    );
  }
  if (!start.issue) return 'name the issue in the prompt itself, in quotes: `"/subbossman #<issue>"`.';
  const orders = known.filter(({ issue }) => issue === start.issue);
  const order = orders.find((each) => !isDone(each));
  if (orders.length && !order) {
    return `the order for #${start.issue} is used up, its work is DONE. A new order of the Owner gets a folder with a new slug.`;
  }
  if (!order) {
    return (
      `there is no written order of the Owner for #${start.issue}. Only if the Owner told you to use a Sub Boss Man ` +
      `for it, write \`.tmp/sub-boss-man/<slug>/order.md\` with the lines \`Issue: #${start.issue}\` and \`Owner's words: ...\`. ` +
      'Otherwise do the work with Leads.'
    );
  }
  if (order.status) return `#${start.issue} is running already: use \`/subbossman resume ${order.slug}\`.`;
  const others = known.filter((each) => each !== order && !isDone(each) && (each.status || each.isStarted));
  if (max === null || others.length < max) return null;
  return (
    `${others.length} of at most ${max} Sub Boss Men are not \`DONE\` yet: ${others.map(({ slug }) => slug).join(', ')}. ` +
    'Wait for one to finish.'
  );
}

/** This tab and, from the line `Tabs: term_1, term_2` of its `state.md`, those it took over from. */
export function tabsOf(tab, folder = FOLDER) {
  if (!tab) return [];
  const lists = subBossMen(folder).map(({ slug }) => read(folder, slug, 'state.md')?.match(/^Tabs:[ \t]*(.+)/m)?.[1].match(/[\w-]+/g) ?? []);
  return [...new Set([tab, ...lists.filter((tabs) => tabs.includes(tab)).flat()])];
}

/** So that two quick starts count before either wrote its state. */
export function markStarted(issue) {
  const order = subBossMen().find((each) => each.issue === issue && !isDone(each));
  if (order) writeFileSync(join(FOLDER, order.slug, 'started'), '');
}
