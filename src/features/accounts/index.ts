/**
 * Public API of the `accounts` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import type { RouteObject } from 'react-router';
import { lazyNamed, lazyRoute } from '@/shared/lib/lazy-page';

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const AccountDetails = lazyNamed(() => import('./AccountDetails'), 'AccountDetails');

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const AccountDetailsPage = lazyNamed(
  () => import('./AccountDetailsPage'),
  'AccountDetailsPage',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const ManageAccountsPage = lazyNamed(
  () => import('./ManageAccountsPage'),
  'ManageAccountsPage',
);

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const AccountsPage = lazyNamed(() => import('./AccountsPage'), 'AccountsPage');

/** Loads the first time it opens; render it inside `Suspense` (blank fallback). */
export const AccountEditor = lazyNamed(() => import('./AccountEditor'), 'AccountEditor');

/** Feature routes. */
export const routes: RouteObject[] = [
  lazyRoute('accounts/manage', ManageAccountsPage),
  lazyRoute('accounts/:accountId', AccountDetailsPage),
];
