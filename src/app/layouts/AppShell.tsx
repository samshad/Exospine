import { TopBarScopeContext, ViewedScopeContext } from '@/components/domain';
import { loadMenusWhenIdle } from '@/components/domain/load-business-menu';
import { type RefusedSaves as RefusedSavesState, useBooks } from '@/db';
import { ALL_BOOKS_SCOPE, hasActiveBusinessBook, isScopeOffered } from '@/domain';
import { AutoPayRunner } from '@/features/scheduled';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { lazyNamed } from '@/shared/lib/lazy-page';
import { WIDE_LAYOUT_QUERY } from '@/shared/lib/layout-queries';
import { Suspense, useEffect, useRef } from 'react';
import { Outlet, useOutletContext } from 'react-router';

import { FiledQuestionHost } from '../providers/FiledQuestionHost';
import { FormattingProvider } from '../providers/FormattingProvider';
import { useBookScopeStore } from '../state/book-scope-store';
import { BottomTabBar } from './BottomTabBar';
import { SaveBanner } from './SaveBanner';
import { ShellUpdateBanner } from './ShellUpdateBanner';
import { TopBar } from './TopBar';
import { usePagePlace } from './use-page-place';

// Not needed at first paint, so each loads in its own chunk and keeps the main one small.
const RefusedSaves = lazyNamed(() => import('./RefusedSaves'), 'RefusedSaves');
const SyncBanner = lazyNamed(() => import('./SyncBanner'), 'SyncBanner');
const CountedBalanceBanner = lazyNamed(
  () => import('./CountedBalanceBanner'),
  'CountedBalanceBanner',
);
const BackupReminderBanner = lazyNamed(
  () => import('./BackupReminderBanner'),
  'BackupReminderBanner',
);
const AttachmentLinker = lazyNamed(() => import('./AttachmentLinker'), 'AttachmentLinker');
const UNDER_SAVES = [
  SyncBanner,
  AutoPayRunner,
  CountedBalanceBanner,
  BackupReminderBanner,
  AttachmentLinker,
];

/** The frame around every Workspace: bars, a banner slot and the current page. */
export function AppShell() {
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  const booksQuery = useBooks();
  const books = booksQuery.data ?? [];
  const { scope, setScope } = useBookScopeStore();
  const businessActive = hasActiveBusinessBook(books);
  const loaded = booksQuery.isSuccess;
  const offered = isScopeOffered(scope, books);
  usePagePlace();
  // The menus that load on first use come ahead of it, once the app is idle.
  useEffect(loadMenusWhenIdle, []);

  // From the First Run Gate, which hears the refusals on every page.
  const refused = useOutletContext<RefusedSavesState>();

  const persistedRequested = useRef(false);

  // Silent one-time persistence request on app startup; failure is non-fatal.
  useEffect(() => {
    if (persistedRequested.current) return;
    persistedRequested.current = true;
    const storage = navigator.storage as StorageManager | undefined;
    if (storage !== undefined && typeof storage.persist === 'function') {
      void storage.persist().catch(() => undefined);
    }
  }, []);

  // A viewed Book that is no longer offered (archived, or no Business Book left): view everything.
  useEffect(() => {
    if (loaded && !offered) setScope(ALL_BOOKS_SCOPE);
  }, [loaded, offered, setScope]);

  return (
    <FiledQuestionHost>
      <FormattingProvider>
        <div className="flex min-h-dvh flex-col">
          <TopBar
            wide={wide}
            hasBusinessBook={businessActive}
            books={books}
            scope={scope}
            onScopeChange={setScope}
          />
          {/* Stacked banners: a newer version first, then save (SRS 03 §1), then Sync; the Backup Reminder last. */}
          <ShellUpdateBanner />
          <SaveBanner />
          <Suspense fallback={null}>
            <RefusedSaves saves={refused.saves} dismiss={refused.dismiss} />
          </Suspense>
          {/* Each in its own Suspense, so one that still loads holds no other back. */}
          {UNDER_SAVES.map((Part, place) => (
            <Suspense key={place} fallback={null}>
              <Part />
            </Suspense>
          ))}
          <main className="mx-auto w-full max-w-[1472px] flex-1 px-4 py-6">
            <TopBarScopeContext value={setScope}>
              <ViewedScopeContext value={scope}>
                <Outlet />
              </ViewedScopeContext>
            </TopBarScopeContext>
          </main>
          {!wide && <BottomTabBar />}
        </div>
      </FormattingProvider>
    </FiledQuestionHost>
  );
}
