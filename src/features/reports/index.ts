/**
 * Public API of the `reports` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import type { ComponentProps } from 'react';
import type { RouteObject } from 'react-router';
import { lazyNamed, lazyRoute } from '@/shared/lib/lazy-page';

import type * as pages from './pages';

/** One loader for every Reports page, so the main chunk holds one preload list. */
const loadPages = () => import('./pages');
type Pages = typeof pages;

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const ReportsHub = lazyNamed<'ReportsHub', ComponentProps<Pages['ReportsHub']>>(
  loadPages,
  'ReportsHub',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const Summary = lazyNamed<'SummaryReport', ComponentProps<Pages['SummaryReport']>>(
  loadPages,
  'SummaryReport',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const CustomReport = lazyNamed<'CustomReport', ComponentProps<Pages['CustomReport']>>(
  loadPages,
  'CustomReport',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const SavedReport = lazyNamed<'SavedReport', ComponentProps<Pages['SavedReport']>>(
  loadPages,
  'SavedReport',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const SavedReportsList = lazyNamed<'SavedReportsList', object>(
  loadPages,
  'SavedReportsList',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const AccountLedger = lazyNamed<'AccountLedger', ComponentProps<Pages['AccountLedger']>>(
  loadPages,
  'AccountLedger',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const AccountLedgerPage = lazyNamed<'AccountLedgerPage', object>(
  loadPages,
  'AccountLedgerPage',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const AccountYear = lazyNamed<'AccountYear', ComponentProps<Pages['AccountYear']>>(
  loadPages,
  'AccountYear',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const AccountYearPage = lazyNamed<'AccountYearPage', object>(loadPages, 'AccountYearPage');

/** `/reports`: forwards to a tab. Loads the first time it opens. */
const ReportsDoor = lazyNamed<'ReportsDoor', object>(loadPages, 'ReportsDoor');

/** Feature routes. */
export const routes: RouteObject[] = [
  lazyRoute('reports', ReportsDoor),
  lazyRoute('reports/ledger/:accountId', AccountLedgerPage),
  lazyRoute('accounts/:accountId/year-ledger', AccountYearPage),
];
