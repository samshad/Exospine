/**
 * Public API of the `settings` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import type { RouteObject } from 'react-router';
import { lazyNamed, lazyRoute } from '@/shared/lib/lazy-page';

export type { HubCardParts } from './components/HubLinkCard';

export const UnsaidImportRefusal = lazyNamed(
  () => import('./UnsaidImportRefusal'),
  'UnsaidImportRefusal',
);

export const CsvImportPage = lazyNamed(() => import('./CsvImportPage'), 'CsvImportPage');

export const DataBackupPage = lazyNamed(() => import('./DataBackupPage'), 'DataBackupPage');

export const FormattingPage = lazyNamed(() => import('./FormattingPage'), 'FormattingPage');

export const SettingsHubPage = lazyNamed(() => import('./SettingsHubPage'), 'SettingsHubPage');

export const routes: RouteObject[] = [
  lazyRoute('settings/formatting', FormattingPage),
  lazyRoute('settings/data-backup/import', CsvImportPage),
];
