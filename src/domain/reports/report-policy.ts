import type { CountingPolicy } from '../entries/counting';

/** The four standard reports (ADR 0028) and the Custom Report. */
export type ReportKind = 'monthly-ledger' | 'account-year' | 'category' | 'summary' | 'custom';

/** Which Counting Policy each report uses: Account Year counts Balance, the rest Realized money. */
export const REPORT_POLICY: Readonly<Record<ReportKind, CountingPolicy>> = {
  'monthly-ledger': 'realized',
  'account-year': 'balance',
  category: 'realized',
  summary: 'realized',
  custom: 'realized',
};
