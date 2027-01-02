// Writes docs/CODE-MAP.md. `--check` writes nothing and exits 1 when the page is out of date.
// By hand: AREAS, ENGINE and REUSE below. Read from src/: screens, query files, where a helper lives.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PAGE = 'docs/CODE-MAP.md';
const REPOSITORIES = 'src/db/repositories';
const HOOKS = 'src/db/hooks';
const BLOCKS = 'src/components/domain';

/**
 * `main` and `screens` (a filter when two areas share a feature) are files directly in the feature.
 * `edit` runs from the editor to its write. `rules` are files in the first `domain` folder.
 * `sql` are starts of repository file names; the longest start that fits decides the area.
 * A name with a dot is a file, any other name is an exported helper.
 */
const AREAS = [
  {
    name: 'Entries and Transfers',
    routes: ['entries', 'entries/:entryId'],
    feature: 'entries',
    main: 'EntriesPage.tsx',
    edit: ['EntryEditor.tsx', 'hooks/use-entry-editor.ts', 'useSaveEntry'],
    editMore: [
      'hooks/entry-submit.ts',
      'hooks/use-transfer-editor.ts',
      'useSaveTransfer',
      'hooks/sections/registry.ts',
    ],
    domain: ['entries'],
    rules: ['entry.ts', 'entry-validation.ts', 'transfer.ts', 'entry-filter.ts', 'counting.ts'],
    sql: [
      'entr',
      'filtered-',
      'linked-',
      'selection-',
      'transfer-',
      'bulk-',
      'repeat-',
      'totals-row',
    ],
    hooks: ['useFilteredEntries', 'useDeleteEntry', 'useBulkEdit'],
    reuse: ['EntryRow', 'EntryFilterBar', 'directionFor', 'filterToSearch'],
  },
  {
    name: 'Scheduled, Subscriptions, Calendar',
    routes: ['entries/scheduled', 'entries/subscriptions', 'entries/calendar'],
    feature: 'scheduled',
    main: 'ScheduledPage.tsx',
    domain: ['schedule'],
    rules: ['recurrence.ts', 'resolution.ts', 'auto-pay.ts', 'batch-pay.ts'],
    sql: ['schedule-'],
    hooks: ['useWaitingEntries', 'useResolve', 'useAutoPayRun'],
    reuse: ['dueDateOf', 'nextDueOn', 'resolutionBlock', 'repeatText'],
  },
  {
    name: 'Accounts',
    routes: ['accounts', 'accounts/:accountId'],
    feature: 'accounts',
    main: 'AccountsPage.tsx',
    edit: ['AccountEditor.tsx', 'hooks/use-account-editor.ts', 'useCreateAccount'],
    editMore: ['useCorrectBalance'],
    domain: ['accounts'],
    rules: ['account.ts', 'account-guards.ts', 'close-plan.ts', 'balance-correction.ts'],
    sql: ['account', 'balance-', 'counted-balance-'],
    hooks: ['useAccounts', 'useAccountSummaries', 'useCloseAccount', 'useMergeAccounts'],
    reuse: ['AccountPicker', 'accountLabels', 'isOnClosedAccount'],
  },
  {
    name: 'Books (Home and Business)',
    routes: ['settings/books'],
    feature: 'books',
    main: 'BooksPage.tsx',
    edit: ['BookEditor.tsx', 'hooks/use-book-editor.ts', 'useCreateBook'],
    domain: ['books'],
    rules: ['book.ts', 'book-scope.ts', 'book-guards.ts'],
    sql: ['book'],
    hooks: ['useBooks', 'useDeleteBook'],
    reuse: ['BookPicker', 'BookPill', 'BookSwitcher', 'isInBookScope', 'hasActiveBusinessBook'],
  },
  {
    name: 'Categories and Saved Titles',
    routes: ['settings/categories', 'settings/categories/suggested', 'settings/saved-titles'],
    feature: 'categories',
    main: 'ManageCategoriesPage.tsx',
    edit: [
      'CategoryEditor.tsx',
      'hooks/use-category-editor.ts',
      'hooks/use-category-save.ts',
      'useSaveCategory',
    ],
    editMore: ['hooks/use-saved-title-editor.ts', 'useUpdateSavedTitle'],
    domain: ['categories', 'saved-titles'],
    rules: ['category.ts', 'category-choices.ts', 'category-help.ts', 'category-merge.ts'],
    sql: ['categor', 'saved-titles-', 'suggested-categories-'],
    hooks: [
      'useCategories',
      'useCategoryHelp',
      'useMergeCategory',
      'useAddSuggestedCategories',
      'useSavedTitles',
    ],
    search: ['CategorySearch', 'CategorySearchField', 'useCategorySearch', 'searchCategories'],
    reuse: ['CategoryPicker', 'CategoryPictureMark', 'categoryPathLabel', 'subcategoriesOf'],
  },
  {
    name: 'Budgets',
    routes: ['plan/budgets', 'plan/budgets/:budgetId'],
    feature: 'budgets',
    main: 'BudgetsManagePage.tsx',
    edit: [
      'BudgetEditor.tsx',
      'hooks/use-budget-editor.ts',
      'hooks/use-budget-saves.ts',
      'useCreateBudget',
    ],
    editMore: ['useUpsertLimit'],
    domain: ['budgets'],
    rules: ['budget.ts', 'period.ts', 'counting.ts', 'progress.ts', 'category-limits.ts'],
    sql: ['budget'],
    hooks: ['useBudgets', 'useBudgetTotals', 'useBudget'],
    reuse: ['ProgressMeter', 'periodAt', 'budgetProgress'],
  },
  {
    name: 'Goals',
    routes: ['plan/goals', 'plan/goals/:goalId'],
    feature: 'goals-loans',
    screens: /Goal/,
    main: 'ManageGoalsPage.tsx',
    edit: ['GoalEditor.tsx', 'hooks/use-goal-editor.ts', 'useCreateGoal'],
    editMore: ['useSaveGoalContribution'],
    domain: ['goals'],
    rules: ['goal.ts', 'progress.ts', 'pace.ts', 'contribution-plan.ts'],
    sql: ['goal'],
    hooks: ['useGoals', 'useGoalSavedTotals', 'useGoalEntries'],
    reuse: ['goalRemaining', 'goalReached', 'goalLinkFits'],
  },
  {
    name: 'Loans',
    routes: ['plan/loans', 'plan/loans/:loanId'],
    feature: 'goals-loans',
    screens: /Loan/,
    main: 'LoansListPage.tsx',
    edit: ['LoanEditor.tsx', 'hooks/use-loan-editor.ts', 'useSaveLoan'],
    editMore: ['useCreateLoan', 'usePayLoan'],
    domain: ['loans'],
    rules: ['loan.ts', 'loan-amounts.ts', 'loan-edit-check.ts', 'pay-plan.ts', 'loan-actions.ts'],
    sql: ['loan'],
    hooks: ['useLoans', 'useLoan', 'useLoanTotals', 'useUndoLoanAction'],
    reuse: ['loanPartOf', 'loanRemaining', 'isWaitingInstallment', 'splitInstallments'],
    note: '`useCreateLoan` saves a new Loan, `useSaveLoan` an edited one.',
  },
  {
    name: 'Reports',
    routes: ['reports', 'reports/custom', 'reports/saved'],
    feature: 'reports',
    main: 'ReportsHub.tsx',
    edit: [
      'CustomReport.tsx',
      'hooks/use-custom-report.ts',
      'hooks/use-save-report.ts',
      'useCreateSavedReport',
    ],
    domain: ['reports'],
    rules: ['report-policy.ts', 'report-filter.ts', 'report-totals.ts', 'saved-report.ts'],
    sql: ['report-', 'saved-report'],
    hooks: ['useReportTotals', 'useBreakdownGroups', 'useTrendGroups', 'useSavedReports'],
    reuse: ['toEntryFilter', 'reportTotals', 'BarChart', 'LineChart'],
  },
  {
    name: 'Tax (rates, filings, payments)',
    routes: ['settings/tax-rates/:taxRateId', 'reports/tax'],
    feature: 'tax',
    main: 'TaxRatesSection.tsx',
    edit: ['TaxRateEditor.tsx', 'hooks/use-tax-rate-editor.ts', 'useUpdateTaxRate'],
    editMore: ['hooks/use-filing-dialog.ts', 'useSaveTaxFiling'],
    domain: ['tax'],
    rules: ['entry-tax.ts', 'tax-rate.ts', 'tax-filing.ts', 'filed-return.ts', 'tax-return.ts'],
    sql: ['tax-'],
    hooks: ['useTaxRates', 'useTaxFilings', 'useTaxPaid', 'useTaxEnabled'],
    reuse: ['TaxPart', 'inclusiveTax', 'formatTaxRate'],
    note: 'The Tax Report screen is `src/features/reports/TaxReport.tsx`.',
  },
  {
    name: 'Overview',
    routes: ['overview'],
    feature: 'overview',
    main: 'OverviewScreen.tsx',
    sql: ['any-entries-', 'day-totals-', 'month-totals-', 'recent-entries-'],
    hooks: ['useMonthTotals', 'useDayTotals', 'useRecentEntries'],
    reuse: ['PlanningCard', 'OverviewCard'],
    note: 'Cards of other features are put in by `src/app/overview/OverviewComposed.tsx`.',
  },
  {
    name: 'Recently Deleted, Undo, Restore',
    routes: ['settings/recently-deleted'],
    feature: 'recently-deleted',
    main: 'RecentlyDeletedPage.tsx',
    domain: ['recently-deleted'],
    rules: ['bundle.ts', 'restore-check.ts', 'restore-repair.ts', 'retention.ts'],
    sql: ['recently-deleted-', 'restore', 'repaired-', 'lost-links', 'category-limits-back'],
    hooks: ['useRecentlyDeleted', 'useRestoreItem', 'useUndoGroup'],
    reuse: ['buildDeleteBundle', 'nextStamp', 'runDelete', 'showUndoToast'],
  },
  {
    name: 'Settings, formatting, currencies',
    routes: ['settings', 'settings/formatting'],
    feature: 'settings',
    screens: /Settings|Formatting/,
    main: 'SettingsHubPage.tsx',
    edit: ['FormattingPage.tsx', 'hooks/use-formatting-page.ts', 'useUpdateFormattingSettings'],
    sql: ['settings-', 'device-preferences-', 'custom-currency-', 'first-run-'],
    hooks: ['useMainCurrency', 'useCustomCurrencies', 'useDevicePreference'],
    reuse: ['SettingsPageHeader', 'CurrencyPicker'],
  },
  {
    name: 'Backup and CSV',
    routes: ['settings/data-backup', 'settings/data-backup/import'],
    feature: 'settings',
    screens: /Backup|Import/,
    main: 'DataBackupPage.tsx',
    domain: ['csv', 'snapshot'],
    rules: ['csv-columns.ts', 'csv-detect.ts', 'csv-import-plan.ts', 'csv-duplicates.ts'],
    sql: ['csv-', 'backup-'],
    hooks: ['useBackupRestore', 'useClearDevice', 'useCsvImport', 'useCsvExport'],
    more: [
      ['Backup format v1', 'src/domain/snapshot', ['backup-schema.ts', 'backup-row-specs.ts']],
      ['Write and restore', 'src/db/snapshot', ['export-snapshot.ts', 'restore-snapshot.ts']],
    ],
    reuse: ['CsvButton', 'serializeCsvRows'],
  },
  {
    name: 'Sync and sign-in',
    feature: 'sync',
    main: 'SignInPageSlot.tsx',
    domain: ['sync'],
    rules: ['merge.ts', 'currency-merge.ts', 'first-join.ts', 'epoch.ts', 'status.ts'],
    sql: ['sync-'],
    hooks: ['useSession', 'useSyncStatus', 'useSyncActions'],
    more: [
      ['Sync engine', 'src/db/sync', ['sync-service.ts', 'sync-pass.ts', 'drive-client.ts']],
      ['Session', 'src/db/session', ['session-service.ts', 'access-token.ts']],
      ['Login server', 'servers/login', ['handler.ts', 'callback.ts', 'refresh.ts']],
    ],
    reuse: ['mergeDevices'],
  },
];

/** The parts every area stands on: `[label, folder, files]`. */
const ENGINE = [
  ['Routes and shell', 'src/app', ['router/routes.ts', 'layouts/AppShell.tsx', 'App.tsx']],
  ['Editor addresses', 'src/app/pages', ['ModalEditorPage.tsx', 'LoanEditorPage.tsx']],
  ['Plan page', 'src/app/plan', ['PlanPage.tsx', 'plan-sections.ts']],
  ['Shared UI state', 'src/app/state', ['book-scope-store.ts']],
  ['Start and providers', 'src/app/providers', ['BootGate.tsx', 'AppProviders.tsx']],
  ['Migrations', 'src/db/schema', ['migrations.ts', 'migrate.ts']],
  ['Worker and client', 'src/db', ['worker/db-worker.ts', 'client/worker-client.ts']],
  ['Save Tracker', 'src/db/save', ['save-tracker.ts', 'save-write.ts', 'save-keys.ts']],
  ['One tab at a time', 'src/db/tabs', ['tab-ownership.ts']],
  ['Query keys', HOOKS, ['query-keys.ts', 'query-client.ts']],
  ['Plain UI parts', 'src/components/ui', ['button.tsx', 'dialog.tsx', 'segmented-control.tsx']],
];

/** Repository files that serve every area. */
const SHARED_SQL = [
  ...['sql-fragment', 'table-columns', 'row-snapshot', 'guarded-delete-', 'marker-', 'reorder-'],
  ...[
    'usage-',
    'merge-guard',
    'json-guards',
    'loan-guards',
    'book-scope-sql',
    'counted-amount-sql',
  ],
];

/** The helpers most worth reusing: `[what for, names]`. */
const REUSE = [
  [
    'Show money',
    ['MoneyAmount', 'formatMoneyDisplay', 'useFormatting', 'totalAmountText', 'TooLargeNotice'],
  ],
  ['Type money', ['AmountInput', 'evaluateAmountExpression', 'parseAmount', 'amountMessage']],
  [
    'Add and round money',
    ['addToSum', 'totalFromSum', 'isTooLarge', 'divideRoundHalfAwayFromZero'],
  ],
  ['Today (live in a screen)', ['useDeviceToday', 'useOpenedOnToday']],
  ['Dates', ['formatCivilDate', 'compareCivilDates', 'addDays', 'addMonths', 'periodOf']],
  ['Date and period fields', ['DateField', 'CivilDateInput', 'PeriodPicker', 'MonthStepper']],
  ['Load states', ['loadState', 'foldQueryStatus', 'LoadError']],
  ['Editors', ['EditorDialog', 'useEditorSession', 'runSave', 'DiscardDialog']],
  ['Form fields', ['TextField', 'SelectField', 'NoteField', 'MoreOptions']],
  ['Press only once', ['useWriteOnce', 'guardSecondPress', 'OwnPressButton']],
  ['Lists', ['ReorderList', 'useHeldOrder', 'CheckRow']],
  ['Long Category lists', ['SearchableList', 'ShowSubcategoriesButton', 'isLongList', 'longList']],
  ['Save failures', ['toastIfNotKept', 'isRetryingSave', 'KeptLine']],
  ['Database writes', ['useReadThenWrite', 'usePlannedWrite', 'saveThroughTracker', 'saveKeys']],
  ['Refresh after a write', ['LEDGER_REFRESH', 'BIN_REFRESH', 'queryKeys']],
  ['Build SQL', ['wherePart', 'joinFragments', 'placeholders', 'scopeFragment']],
  ['Plain helpers', ['ok', 'err', 'oneOf', 'nameKey', 'bySortOrder', 'deviceNow']],
  ['Ids and addresses', ['newId', 'newEntryId', 'entryPath', 'lazyRoute']],
];

const faults = [];
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const list = (path) => (existsSync(join(ROOT, path)) ? readdirSync(join(ROOT, path)).sort() : []);
const isTest = (path) => /__tests__|\.test\./.test(path);
const code = (text) => `\`${text}\``;

function must(path) {
  if (!existsSync(join(ROOT, path))) faults.push(`${path} does not exist`);
  return path;
}

/** Where every exported function, constant and class of the shared layers is written. */
function exportedNames() {
  const homes = new Map();
  for (const top of ['src/components', 'src/db', 'src/domain', 'src/shared']) {
    for (const file of readdirSync(join(ROOT, top), { recursive: true })) {
      const path = `${top}/${file.replaceAll('\\', '/')}`;
      if (!/\.tsx?$/.test(path) || isTest(path)) continue;
      for (const [, name] of read(path).matchAll(
        /^export (?:async )?(?:function|const|class) (\w+)/gm,
      )) {
        homes.set(name, [...(homes.get(name) ?? []), path]);
      }
    }
  }
  return homes;
}

const homes = exportedNames();

/** The file of a helper, or null when its name says it ("How to read it" on the page). */
function helperFile(name, near) {
  const found = homes.get(name) ?? [];
  if (found.length !== 1) {
    faults.push(`helper ${name} ${found.length ? `is in ${found.join(', ')}` : 'does not exist'}`);
    return null;
  }
  const [path] = found;
  const kebab = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  if ([`${BLOCKS}/${name}.tsx`, `${HOOKS}/${kebab}.ts`].includes(path)) return null;
  return near.includes(dirname(path)) ? basename(path) : path.slice('src/'.length);
}

/** Helpers with their files; those of one file stand together, joined by "+". */
function helpers(names, near = []) {
  const byFile = new Map();
  for (const name of names) {
    const file = helperFile(name, near) ?? name;
    byFile.set(file, [...(byFile.get(file) ?? []), name]);
  }
  return [...byFile]
    .map(
      ([file, group]) =>
        group.map(code).join(' + ') +
        (file === group[0] ? '' : ` (${code(file.replace(/\.tsx?$/, ''))})`),
    )
    .join(', ');
}

const files = (folder, names) =>
  `${code(`${must(folder)}/`)}: ${names.map((name) => (must(`${folder}/${name}`), code(name.replace(/\.tsx?$/, '')))).join(', ')}`;

const sqlStarts = [...AREAS.flatMap(({ name, sql }) => sql.map((start) => [start, name]))];
sqlStarts.push(...SHARED_SQL.map((start) => [start, 'shared']));

/** The repository files of each area. */
function repositoriesByArea() {
  const byArea = new Map();
  const used = new Set();
  for (const file of list(REPOSITORIES).filter((name) => name.endsWith('.ts') && !isTest(name))) {
    const [best] = sqlStarts
      .filter(([start]) => file.startsWith(start))
      .sort(([a], [b]) => b.length - a.length);
    if (!best) {
      faults.push(`${REPOSITORIES}/${file} belongs to no area`);
      continue;
    }
    used.add(best[0]);
    byArea.set(best[1], [...(byArea.get(best[1]) ?? []), file.replace(/\.ts$/, '')]);
  }
  for (const [start] of sqlStarts) {
    if (!used.has(start)) faults.push(`${REPOSITORIES}/${start}* does not exist`);
  }
  return byArea;
}

const repositories = repositoriesByArea();

function checkFolders(parent, claimed) {
  for (const entry of readdirSync(join(ROOT, parent), { withFileTypes: true })) {
    if (!entry.isDirectory() || isTest(entry.name) || claimed.includes(entry.name)) continue;
    faults.push(`${parent}/${entry.name} belongs to no area`);
  }
}

function checkRoutes() {
  const text = [
    'src/app/router/routes.ts',
    ...list('src/features').map((f) => `src/features/${f}/index.ts`),
  ]
    .map((path) => read(must(path)))
    .join('\n');
  for (const route of AREAS.flatMap(({ routes = [] }) => routes)) {
    if (!text.includes(`'${route}'`)) faults.push(`route ${route} does not exist`);
  }
}

function areaText(area) {
  const folder = `src/features/${area.feature}`;
  const step = (name) =>
    name.includes('.') ? (must(`${folder}/${name}`), code(name)) : helpers([name], [HOOKS]);
  const also = (names) => {
    const own = names.filter((name) => name.includes('.')).map(step);
    return [
      ...own,
      helpers(
        names.filter((name) => !name.includes('.')),
        [HOOKS],
      ),
    ].join(', ');
  };
  must(`${folder}/${area.main}`);
  const others = list(folder).filter(
    (name) =>
      name.endsWith('.tsx') && name !== area.main && (!area.screens || area.screens.test(name)),
  );
  const domains = (area.domain ?? []).map((name) => `src/domain/${name}`);
  const mainSql = (repositories.get(area.name) ?? []).filter((name) =>
    /(s-repository|-query|-queries)$|^(filtered|linked)-|^(custom-currency|loan-save|recently-deleted|tax-settlement)-repository$/.test(
      name,
    ),
  );
  const restSql = area.sql
    .filter((start) =>
      (repositories.get(area.name) ?? []).some(
        (name) => name.startsWith(start) && !mainSql.includes(name),
      ),
    )
    .map((start) => `${start}*`);
  const lines = [
    `Screen ${code(`${folder}/`)}: **${code(area.main)}**${others.map((name) => `, ${code(name.replace(/\.tsx$/, ''))}`).join('')}`,
  ];
  if (area.edit) {
    const more = area.editMore ? `; also ${also(area.editMore)}` : '';
    lines.push(`Edit and save: ${area.edit.map(step).join(' → ')}${more}`);
  }
  if (area.rules) lines.push(`Rules ${files(domains[0], area.rules)}`);
  for (const [label, base, names] of area.more ?? []) lines.push(`${label} ${files(base, names)}`);
  lines.push(
    `Database: ${[...mainSql.map((name) => name.replace(/-repository$/, '')), ...restSql].map(code).join(', ')}; hooks ${helpers(area.hooks, [HOOKS])}`,
  );
  if (area.search) lines.push(`Search: ${helpers(area.search)}`);
  lines.push(`Reuse: ${helpers(area.reuse, domains)}`);
  if (area.note) lines.push(area.note);
  const routes = (area.routes ?? []).map((route) => code(`/${route}`)).join(', ');
  return `### ${area.name}\n\n${routes ? `${routes}\n\n` : ''}${lines.map((line) => `- ${line}`).join('\n')}\n`;
}

function pageText() {
  const sharedSql = (repositories.get('shared') ?? []).map(code).join(', ');
  return `# Code Map

Where things are and what to reuse. **Not for blind QA** (\`lead-qa-verification\`, \`test-writer\`, \`browser-walker\`).

- Shows what is on \`dev\`, so only merged work. Work in progress (#34, #36) stands in its build plan (\`docs/specs/\`) and its branch.
- Every shared name: [contract map](ROADMAP.md#contract-map). Layers and folder roles: [\`ARCHITECTURE.md\`](ARCHITECTURE.md).
- Built by \`node docs/code-map/build.mjs\`; change the lists in that script, never this page.

**How to read it.** A feature's \`hooks/\`, \`model/\` and \`components/\` stand beside its screens. Database files are in \`${REPOSITORIES}/\` (\`loans\` is \`loans-repository.ts\`; \`loan*\` stands for the rest), data hooks in \`${HOOKS}/\`. A helper with no file behind it is in the file of its name: \`useLoans\` in \`${HOOKS}/use-loans.ts\`, \`EntryRow\` in \`${BLOCKS}/EntryRow.tsx\`. Else its file follows in brackets, without the ending; "+" joins helpers of one file. These paths start at \`src/\`, or are in the folder the area names.

## Areas

${AREAS.map(areaText).join('\n')}
## App and database base

${ENGINE.map(([label, folder, names]) => `- ${label} ${files(folder, names)}`).join('\n')}
- Shared SQL \`${REPOSITORIES}/\`: ${sharedSql}

## Reuse first

${REUSE.map(([label, names]) => `- ${label}: ${helpers(names)}`).join('\n')}
`;
}

checkFolders(
  'src/features',
  AREAS.map(({ feature }) => feature),
);
checkFolders('src/domain', [
  ...AREAS.flatMap(({ domain = [] }) => domain),
  ...['money', 'dates', 'text'], // Their helpers stand under "Reuse first".
]);
checkRoutes();
const page = pageText();

if (faults.length > 0) {
  console.error(faults.map((fault) => `code map: ${fault}`).join('\n'));
  process.exitCode = 1;
} else if (!process.argv.includes('--check')) {
  writeFileSync(join(ROOT, PAGE), page);
  console.log(`${PAGE}: ${page.length} characters`);
} else if (!existsSync(join(ROOT, PAGE)) || read(PAGE).replaceAll('\r\n', '\n') !== page) {
  console.error(`${PAGE} is out of date: run node docs/code-map/build.mjs`);
  process.exitCode = 1;
}
