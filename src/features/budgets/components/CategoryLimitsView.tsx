import { LoadError, ProgressMeter, usePercentLabel } from '@/components/domain';
import { isLongList, longList } from '@/components/domain/long-category-list';
import { SearchableList } from '@/components/domain/SearchableList';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { CategoryId } from '@/domain';
import { cn } from 'cn';
import { Loader2Icon } from 'lucide-react';

import type { CategoryLimitsData } from '../model/category-limits-data';
import { DETAIL_LOAD_FAILED_TEXT } from '../model/budget-detail-text';
import { LIMITS_TITLE } from '../model/budget-text';
import {
  ALLOCATED_BAR_LABEL,
  CONVERTING_TEXT,
  LIMIT_MODE_LABEL,
  LIMIT_MODES,
  NO_SCOPE_TEXT,
} from '../model/category-limits-text';
import type { AllocatedModel, LimitCardModel } from '../model/category-limits-rows';
import { CategoryLimitRow } from './CategoryLimitRow';
import { LimitDialog } from './LimitDialog';

/** "Allocated · sum / target" over a bar that turns to the over band, with a badge, when the limits pass the Budget. */
function AllocatedBar({ allocated }: { allocated: AllocatedModel }) {
  const label = usePercentLabel(allocated.ratio);
  return (
    <div className="sticky top-0 z-10 -mx-1 flex flex-col gap-1 bg-background px-1 py-2">
      <p className={cn('text-sm font-medium', allocated.over && 'text-destructive')}>
        {allocated.text}
      </p>
      <ProgressMeter
        ratio={allocated.ratio}
        band={allocated.over ? 'over' : 'normal'}
        label={label}
        name={ALLOCATED_BAR_LABEL}
      />
    </div>
  );
}

const NOTHING_PICKED: ReadonlySet<never> = new Set();

/** One card per Category. A long list has a search, and its Subcategories start closed. */
function LimitCards({
  cards,
  data,
}: {
  cards: readonly LimitCardModel[];
  data: CategoryLimitsData;
}) {
  const long = isLongList(cards);
  const ids = new Set(cards.flatMap(({ main, subs }) => [main.id, ...subs.map((sub) => sub.id)]));
  const stay = new Set([
    ...cards.flatMap(({ subs }) => subs.filter((sub) => sub.hasLimit).map((sub) => sub.id)),
    ...data.spent,
    ...data.removed,
  ]);
  const cardsFor = (found: ReadonlySet<CategoryId> | null) =>
    long
      ? longList(cards, { stay, opened: data.expanded, found }, NOTHING_PICKED).flatMap(
          ({ main, subs, closed }) => {
            const card = cards.find((candidate) => candidate.main.id === main.id);
            if (card === undefined) return [];
            const firstId = card.subs.find((sub) => !subs.includes(sub))?.id;
            return [{ card: { ...card, subs }, closed: { count: closed, firstId } }];
          },
        )
      : cards.map((card) => ({ card, closed: undefined }));

  const list = (drawn: ReturnType<typeof cardsFor>) =>
    drawn.length > 0 && (
      <ul className="flex flex-col gap-2">
        {drawn.map(({ card, closed }) => (
          <CategoryLimitRow
            key={card.main.id}
            card={card}
            open={data.expanded.has(card.main.id)}
            closed={closed}
            onToggle={data.onToggle}
            onEdit={data.onEdit}
          />
        ))}
      </ul>
    );

  return (
    <SearchableList
      long={long}
      categories={data.categories.filter((category) => ids.has(category.id))}
    >
      {(found) => list(cardsFor(found))}
    </SearchableList>
  );
}

/** Category limits (03 §2.5.6): the header with the Amount / Percent switch, the Allocated bar and one card per Category. */
export function CategoryLimitsView({ data }: { data: CategoryLimitsData }) {
  const { budget, model } = data;
  if (budget === null) return null;
  return (
    <section className="flex flex-col gap-3">
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {budget.name}
          </p>
          <h1 className="text-[28px] leading-tight font-semibold">{LIMITS_TITLE}</h1>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="flex-1 sm:flex-none [&>div]:flex">
            <SegmentedControl
              label={LIMIT_MODE_LABEL}
              options={LIMIT_MODES}
              value={data.mode}
              disabled={data.converting}
              onChange={data.onMode}
            />
          </div>
          {data.converting && (
            <Loader2Icon
              role="status"
              aria-label={CONVERTING_TEXT}
              className="size-4 animate-spin text-muted-foreground"
            />
          )}
        </div>
      </header>
      {data.status === 'error' && (
        <LoadError message={DETAIL_LOAD_FAILED_TEXT} onRetry={data.retry} />
      )}
      {model !== null && (
        <>
          <AllocatedBar allocated={model.allocated} />
          {model.cards.length === 0 ? (
            <p className="text-sm text-muted-foreground">{NO_SCOPE_TEXT}</p>
          ) : (
            <LimitCards cards={model.cards} data={data} />
          )}
        </>
      )}
      {data.editing !== null && (
        <LimitDialog
          key={data.editing.category.id}
          editing={data.editing}
          mode={data.mode}
          currencyCode={budget.currency}
          saving={data.saving}
          held={data.held}
          heldLine={data.heldLine}
          readFailed={data.readFailed}
          check={data.check}
          onSave={data.onSave}
          onRemove={data.onRemove}
          onCancel={data.onCancel}
        />
      )}
    </section>
  );
}
