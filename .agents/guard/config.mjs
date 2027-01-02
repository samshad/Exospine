// Reads `.agents/workflow.config.json` and says what is wrong with it. The one check of the settings:
// a missing or misspelt one is named, and never replaced by a number of our own.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('../workflow.config.json', import.meta.url));

export const readConfig = (file = FILE) => JSON.parse(readFileSync(file, 'utf8'));

/** `null` is no limit. */
const isLimit = (value) => value === null || (typeof value === 'number' && value >= 0);
const isNumber = (value) => typeof value === 'number' && value > 0;
const isNumbers = (value) => Array.isArray(value) && value.length > 0 && value.every(isNumber);
const isRoute = (value) => Boolean(value?.model && value?.effort);

const isSwitch = (value) => typeof value === 'boolean';
const isDateOrNull = (value) => value === null || (typeof value === 'string' && !Number.isNaN(Date.parse(value)));

const LEADS = ['architect', 'coreData', 'frontendUx', 'qaVerification', 'releaseSecurity'];
const PROFILE = ['maxSubBossMen', 'maxLeadsPerSubBossman', 'maxConcurrentLeads', 'maxTotalWorkers', ...LEADS.map((lead) => `maxWorkersPerLead.${lead}`)];
const ROUTES = ['bossManDefault', 'lead', 'workerSpecialist', 'workerImplementer', 'workerTestWriter', 'workerBrowserWalker', 'workerExplorer'];
const SETTINGS = [
  ...['maxFullRuns', 'vitestMaxWorkers', 'browserMaxWorkers'].map((name) => [`testing.${name}`, (value) => Number.isInteger(value) && value > 0]),
  ['throttleMode', (value) => ['graceful-drain', 'immediate-stop'].includes(value)],
  ...['enabled', 'allowAutoMergeGreenPr', 'allowNonMajorDecisions'].map((name) => [`awayMode.${name}`, isSwitch]),
  ...['preApprovedPrs', 'queuedIssues'].map((name) => [`awayMode.${name}`, Array.isArray]),
  ['awayMode.expiresAt', isDateOrNull],
  ...['bossMan', 'subBossMan', 'lead'].map((role) => [`contextLimits.${role}.proactiveHandoffK`, isLimit]),
  ...['worker', 'explorer'].map((role) => [`contextLimits.${role}.targetBudgetK`, isLimit]),
  ...['bossMan', 'subBossMan', 'lead', 'worker', 'explorer'].map((role) => [`contextLimits.${role}.hardCapK`, isLimit]),
  ['contextLimits.warningStepsK', isNumbers],
  ...['targetChangedFiles', 'maxChangedFiles', 'maxReadFiles', 'explorerMaxReadFiles'].map((name) => [`taskSizing.${name}`, isLimit]),
  ...['workerFixAttempts', 'leadEscalateAfterWorkerFails'].map((name) => [`retries.${name}`, isLimit]),
  ...['checkIntervalMinutes', 'leadStallTimeoutMinutes', 'workerStallTimeoutMinutes'].map((name) => [
    `watchdog.${name}`,
    isNumber,
  ]),
  ...['claude', 'gemini'].flatMap((platform) => ROUTES.map((name) => [`models.${platform}.${name}`, isRoute])),
];

const at = (config, path) => path.split('.').reduce((value, key) => value?.[key], config);

/** What is missing or wrong, each as one short text. */
export function problemsIn(config) {
  const settings = [...SETTINGS];
  for (const name of Object.keys(config.profiles ?? {})) {
    settings.push(...PROFILE.map((limit) => [`profiles.${name}.${limit}`, isLimit]));
  }
  const problems = settings
    .filter(([path, isRight]) => !isRight(at(config, path)))
    .map(([path]) => `\`${path}\` is ${at(config, path) === undefined ? 'missing' : 'not valid'}`);
  for (const [role, { proactiveHandoffK, targetBudgetK, hardCapK }] of Object.entries(config.contextLimits ?? {})) {
    const handoff = proactiveHandoffK ?? targetBudgetK;
    if (isNumber(handoff) && isNumber(hardCapK) && handoff > hardCapK) problems.push(`\`contextLimits.${role}\` hands over after its hard cap`);
  }
  if (!config.profiles?.[config.activeProfile]) problems.unshift(`\`activeProfile\` "${config.activeProfile}" is no profile`);
  if (!config.models?.[config.leadAndWorkerPlatform]) {
    problems.unshift(`\`leadAndWorkerPlatform\` "${config.leadAndWorkerPlatform}" has no models`);
  }
  return problems;
}

/** The same for the file itself, also when it is gone or no JSON. */
export function configProblems(file = FILE) {
  try {
    return problemsIn(readConfig(file));
  } catch (error) {
    return [`the file cannot be read (${error.message})`];
  }
}
