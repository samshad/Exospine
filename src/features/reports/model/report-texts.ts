/** The Reports hub's words (docs/srs/03 §2.6.1; owner decisions 3 and 4 of the M4.2b plan). */
export const REPORTS_SUBTITLE_TEXT =
  'Monthly spending lists, yearly balances, and category breakdowns.';
/** The subtitle while Tax is on. */
export const REPORTS_TAX_SUBTITLE_TEXT =
  'Tax summaries, monthly spending lists, yearly balances, and category breakdowns.';
export const TAX_REPORT_TEXT = 'Tax Report';
export const TAX_OFF_TITLE_TEXT = 'Tax is off';
export const TAX_OFF_HINT_TEXT =
  'Turn on Tax to see tax collected, tax paid and your filed periods.';
export const TAX_REPORT_ERROR_TEXT = 'Could not load the Tax report for this period.';
export const MONTHLY_LEDGER_TEXT = 'Monthly Ledger';
export const ACCOUNT_YEAR_TEXT = 'Account Year';
/** Toast when a report has no rows to download; no file is made. */
export const NOTHING_TO_DOWNLOAD_TEXT = 'Nothing to download for this period.';
/** The name of the chart switch on the Account Year and Category reports. */
export const CHART_SWITCH_LABEL = 'Chart';
/** The door every "Reports" link and Back goes to; it forwards to a tab. */
export const REPORTS_PATH = '/reports';
export const SUMMARY_PATH = '/reports/summary';
export const CUSTOM_REPORT_PATH = '/reports/custom';
/** The "Saved Custom Reports" page. */
export const SAVED_REPORTS_PATH = '/reports/saved';
/** The hub chip that opens the full list. */
export const allSavedText = (total: number): string => `All saved (${String(total)})`;

/** The hub's tabs, in order, each with the address it lives at (the tabs are views of one page). */
export const REPORT_TABS = [
  { value: 'tax', path: '/reports/tax' },
  { value: 'monthly-ledger', path: '/reports/monthly-ledger' },
  { value: 'account-year', path: '/reports/account-year' },
  { value: 'category', path: '/reports/category' },
] as const;

export type ReportTab = (typeof REPORT_TABS)[number]['value'];

/** The tabs a person can open: the Tax tab only while Tax is on. */
export const shownReportTabs = (taxOn: boolean): readonly ReportTab[] =>
  REPORT_TABS.map((tab) => tab.value).filter((tab) => taxOn || tab !== 'tax');

/** The tab an address shows; the Monthly Ledger for any other. */
export function reportTabOf(pathname: string): ReportTab {
  return (
    REPORT_TABS.find((tab) => tab.path === pathname.replace(/\/$/, ''))?.value ?? 'monthly-ledger'
  );
}

/** A tab's address. */
export const reportTabPath = (tab: ReportTab): string =>
  REPORT_TABS.find((entry) => entry.value === tab)?.path ?? '/reports/monthly-ledger';
