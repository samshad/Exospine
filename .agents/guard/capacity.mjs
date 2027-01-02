// Do more Leads or workers run than the active profile of `.agents/workflow.config.json` allows?
// It only warns: a wrong count, or a replacement beside the old one, must never stop work.
// The Leads of one Sub Boss Man are the exception of the Owner: one too many is refused before it starts.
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
  // `null` is no limit; a missing one is reported by the notices hook.
  const full = limits.find(([, now, max]) => typeof max === 'number' && now > max);
  if (!full) return null;
  const [name, now, max] = full;
  return (
    `${now} run now, but \`${name}\` of the profile "${config.activeProfile}" is ${max}. ` +
    'Release each finished or replaced one, and start no more until there is room.'
  );
}

/**
 * Why a Sub Boss Man may not start `count` more Leads, or null. `tabs` are its own tab and those of the
 * sessions it took over from; without any, every live Lead counts. `live` is asked only when it matters.
 */
export function subBossManLeadsRefusal(tabs, count, live, config) {
  const max = config.profiles?.[config.activeProfile]?.maxLeadsPerSubBossman;
  if (max === null) return null;
  if (typeof max !== 'number') {
    return '`maxLeadsPerSubBossman` of the active profile cannot be read in `.agents/workflow.config.json`. Tell Boss Man or the Owner.';
  }
  let leads;
  try {
    leads = live().filter(({ role, startedBy }) => role === 'lead' && (!tabs.length || tabs.includes(startedBy))).length;
  } catch {
    return 'Orca does not say which Leads run, so they cannot be counted. Wait a few seconds and try again.';
  }
  if (leads + count <= max) return null;
  return (
    `a Sub Boss Man may have ${max} Leads at a time in the profile "${config.activeProfile}" (\`maxLeadsPerSubBossman\`); ` +
    `${leads} run now and this starts ${count} more. Release a finished one first, also when the new one replaces it.`
  );
}
