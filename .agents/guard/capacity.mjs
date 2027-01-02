// Do more Leads or workers run than the active profile of `.agents/workflow.config.json` allows?
// It only warns: a wrong count, or a replacement beside the old one, must never stop work.
const WORKERS = new Set(['worker', 'explorer']);
/** `lead-core-data` is `coreData` in `maxWorkersPerLead`. */
const keyOf = (lead) => lead?.replace(/^lead-/, '').replace(/-(\w)/g, (_, letter) => letter.toUpperCase());

/**
 * The warning after a start, or null. `by` is the session that started it:
 * `{ role, name, tab }`, such as `{ role: 'lead', name: 'lead-architect', tab: 'term_1' }`.
 */
export function capacityWarning(by, live, config) {
  const profile = config.profiles?.[config.activeProfile] ?? {};
  const leads = live.filter(({ role }) => role === 'lead');
  const workers = live.filter(({ role }) => WORKERS.has(role));
  const own = (sessions) => sessions.filter(({ startedBy }) => by.tab && startedBy === by.tab).length;
  const key = keyOf(by.name);
  const limits =
    by.role === 'lead'
      ? [
          ['maxTotalWorkers', workers.length, profile.maxTotalWorkers],
          [`maxWorkersPerLead.${key}`, own(workers), profile.maxWorkersPerLead?.[key]],
        ]
      : [['maxConcurrentLeads', leads.length, profile.maxConcurrentLeads]];
  if (by.role === 'subBossMan') limits.push(['maxLeadsPerSubBossman', own(leads), profile.maxLeadsPerSubBossman]);
  // `null` is no limit; a missing one is reported by the notices hook.
  const full = limits.find(([, now, max]) => typeof max === 'number' && now > max);
  if (!full) return null;
  const [name, now, max] = full;
  return (
    `${now} run now, but \`${name}\` of the profile "${config.activeProfile}" is ${max}. ` +
    'Release each finished or replaced one, and start no more until there is room.'
  );
}
