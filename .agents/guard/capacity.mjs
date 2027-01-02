// Do more Leads or workers run than the active profile of `.agents/workflow.config.json` allows?
// The totals and the Leads of one Sub Boss Man are hard stops of the Owner: one too many is refused before
// it starts (`startRefusal`). `maxWorkersPerLead` only warns, after the start (`capacityWarning`).
const WORKERS = new Set(['worker', 'explorer']);
/** `lead-core-data` is `coreData` in `maxWorkersPerLead`. */
const keyOf = (lead) => lead?.replace(/^lead-/, '').replace(/-(\w)/g, (_, letter) => letter.toUpperCase());

const isLead = ({ role }) => role === 'lead';
const isWorker = ({ role }) => WORKERS.has(role);

/**
 * The warning after a start, or null. `by` is the session that started it:
 * `{ role, name, tab }`, such as `{ role: 'lead', name: 'lead-architect', tab: 'term_1' }`.
 * The totals are here too, for starts so close together that neither saw the other.
 */
export function capacityWarning(by, live, config) {
  const profile = config.profiles?.[config.activeProfile] ?? {};
  const workers = live.filter(isWorker);
  const own = workers.filter(({ startedBy }) => by.tab && startedBy === by.tab).length;
  const key = keyOf(by.name);
  const limits =
    by.role === 'lead'
      ? [
          ['maxTotalWorkers', workers.length, profile.maxTotalWorkers],
          [`maxWorkersPerLead.${key}`, own, profile.maxWorkersPerLead?.[key]],
        ]
      : [['maxConcurrentLeads', live.filter(isLead).length, profile.maxConcurrentLeads]];
  // `null` is no limit; a missing one is reported by the notices hook.
  const full = limits.find(([, now, max]) => typeof max === 'number' && now > max);
  if (!full) return null;
  const [name, now, max] = full;
  return (
    `${now} run now, but \`${name}\` of the profile "${config.activeProfile}" is ${max}. ` +
    'Release each finished or replaced one, and start no more until there is room.'
  );
}

/** The hard stops of each role: the setting, whom it counts, and only the own ones or all on this PC. */
const STOPS = {
  bossMan: [['maxConcurrentLeads', 'Leads', isLead]],
  subBossMan: [
    ['maxLeadsPerSubBossman', 'Leads of one Sub Boss Man', isLead, 'own'],
    ['maxConcurrentLeads', 'Leads', isLead],
  ],
  lead: [['maxTotalWorkers', 'Workers', isWorker]],
};

/**
 * Why `by` may not start `count` more, or null. `by.tabs` are its own tab and those of the sessions it
 * took over from; without any, every live one counts as its own. `live` is asked only when it matters.
 */
export function startRefusal(by, count, live, config) {
  const profile = config.profiles?.[config.activeProfile] ?? {};
  const stops = (STOPS[by.role] ?? []).filter(([name]) => profile[name] !== null);
  if (!stops.length || !count) return null;
  const unread = stops.find(([name]) => typeof profile[name] !== 'number');
  if (unread) return `\`${unread[0]}\` of the active profile cannot be read in \`.agents/workflow.config.json\`. Tell whoever started you, or the Owner.`;
  let agents;
  try {
    agents = live();
  } catch {
    return 'Orca does not say who runs, so nobody can be counted. Wait a few seconds and try again.';
  }
  for (const [name, whom, counts, own] of stops) {
    const isIn = ({ startedBy }) => !own || !by.tabs.length || by.tabs.includes(startedBy);
    const now = agents.filter((agent) => counts(agent) && isIn(agent)).length;
    if (now + count <= profile[name]) continue;
    return (
      `the profile "${config.activeProfile}" allows ${profile[name]} ${whom} at a time (\`${name}\`); ` +
      `${now} run now and this starts ${count} more. Release a finished one first, also when the new one replaces it.`
    );
  }
  return null;
}
