import { LoadError } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { modalState } from '@/shared/lib/modal-route';
import { ENTRIES_LOAD_FAILED_TEXT } from '@/shared/lib/load-texts';
import { newScheduledEntryPath } from '@/shared/lib/new-entry-address';
import { Link, useLocation } from 'react-router';

import { PAY_ALL_TEXT } from '../model/batch-texts';
import type { ScheduledPageData } from '../model/scheduled-page';
import { ADD_SCHEDULED_TEXT, SCHEDULED_TITLE } from '../model/scheduled-texts';
import { WaitingRow } from './WaitingRow';

/** The Scheduled page: header, then waiting rows in groups, or the load error or the empty text. */
export function ScheduledView({ page }: { page: ScheduledPageData }) {
  const location = useLocation();
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{SCHEDULED_TITLE}</h1>
        <Button asChild>
          <Link to={newScheduledEntryPath()} state={modalState(location)}>
            {ADD_SCHEDULED_TEXT}
          </Link>
        </Button>
        <Button variant="outline" disabled={page.payAllDisabled} onClick={page.payAll}>
          {PAY_ALL_TEXT}
        </Button>
      </header>
      {page.status === 'error' && (
        <LoadError message={ENTRIES_LOAD_FAILED_TEXT} onRetry={page.retry} />
      )}
      {page.status === 'ready' && page.groups.length === 0 && (
        <p className="rounded-md border px-4 py-12 text-center font-medium">{page.emptyText}</p>
      )}
      {page.status === 'ready' &&
        page.groups.map((group) => (
          <section key={group.window} aria-labelledby={`scheduled-${group.window}`}>
            <h2 id={`scheduled-${group.window}`} className="mb-2 text-lg font-semibold">
              {group.heading}
            </h2>
            <ul className="divide-y overflow-hidden rounded-lg border">
              {group.items.map((item) => (
                <li key={item.entry.id}>
                  <WaitingRow item={item} books={page.books} onResolve={page.onResolve} />
                </li>
              ))}
            </ul>
          </section>
        ))}
    </section>
  );
}
