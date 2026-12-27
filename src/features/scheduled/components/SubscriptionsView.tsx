import { LoadError } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { INCOME_TEXT } from '@/shared/lib/common-texts';
import { ENTRIES_LOAD_FAILED_TEXT } from '@/shared/lib/load-texts';

import type { SubscriptionsPageData } from '../model/subscriptions-page';
import { PAY_SUBSCRIPTIONS_TEXT, SUBSCRIPTIONS_TITLE } from '../model/subscriptions-texts';
import { SeriesRow } from './SeriesRow';

type Group = SubscriptionsPageData['groups'][number];

function SeriesList({ items, page }: { items: Group['costs']; page: SubscriptionsPageData }) {
  return (
    <ul className="divide-y overflow-hidden rounded-lg border">
      {items.map((series) => (
        <li key={series.item.entry.id}>
          <SeriesRow series={series} books={page.books} onResolve={page.onResolve} />
        </li>
      ))}
    </ul>
  );
}

function CurrencyBlock({ group, page }: { group: Group; page: SubscriptionsPageData }) {
  const headingId = `subscriptions-${group.currency}`;
  return (
    <section aria-labelledby={headingId}>
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="text-lg font-semibold">
          {group.currency}
        </h2>
        <p className="flex flex-wrap gap-x-4 text-sm">
          <span>{group.monthlyText}</span>
          <span>{group.next12Text}</span>
        </p>
      </header>
      {group.costs.length > 0 && <SeriesList items={group.costs} page={page} />}
      {group.income.length > 0 && (
        <section aria-label={`${group.currency} ${INCOME_TEXT}`} className="mt-3">
          <p className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold">{INCOME_TEXT}</span>
            <span>{group.incomeText}</span>
          </p>
          <SeriesList items={group.income} page={page} />
        </section>
      )}
    </section>
  );
}

function Body({ page }: { page: SubscriptionsPageData }) {
  if (page.status === 'error') {
    return <LoadError message={ENTRIES_LOAD_FAILED_TEXT} onRetry={page.retry} />;
  }
  if (page.status === 'loading') return null;
  if (page.groups.length === 0) {
    return <p className="rounded-md border px-4 py-12 text-center font-medium">{page.emptyText}</p>;
  }
  return page.groups.map((group) => (
    <CurrencyBlock key={group.currency} group={group} page={page} />
  ));
}

/** The Subscriptions page: header, then one block per currency, or the load error or the empty text. */
export function SubscriptionsView({ page }: { page: SubscriptionsPageData }) {
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{SUBSCRIPTIONS_TITLE}</h1>
        <Button variant="outline" disabled={page.payAllDisabled} onClick={page.payAll}>
          {PAY_SUBSCRIPTIONS_TEXT}
        </Button>
      </header>
      <Body page={page} />
    </section>
  );
}
