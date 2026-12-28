import { MoneyAmount } from '@/components/domain';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { type CategoryKind, negateTotal } from '@/domain';
import { sharePercentText } from '@/shared/lib/share-texts';

import type { AccountDetailsData } from '../model/account-details-data';

/** Where the period's money went (Spending) or came from (Income), by main Category. */
export function CategoryBreakdown({ data }: { data: AccountDetailsData }) {
  const { rows, side } = data;
  return (
    <section aria-labelledby="account-categories" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="account-categories" className="text-xl font-semibold">
          Categories
        </h2>
        <Tabs
          value={side}
          onValueChange={(value) => {
            if (value === 'expense' || value === 'income')
              data.onSide(value satisfies CategoryKind);
          }}
        >
          <TabsList>
            <TabsTrigger value="expense">Spending</TabsTrigger>
            <TabsTrigger value="income">Income</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {rows?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {side === 'expense' ? 'No spending in this period' : 'No income in this period'}
        </p>
      )}
      {rows !== null && rows.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border">
          {rows.map((row) => {
            const selected = data.selectedCategoryId === row.category.id;
            return (
              <li key={row.category.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    data.onSelectCategory(selected ? null : row.category.id);
                  }}
                  className={
                    selected
                      ? 'flex min-h-[44px] w-full flex-wrap items-center gap-x-3 bg-accent px-3 py-2 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none'
                      : 'flex min-h-[44px] w-full flex-wrap items-center gap-x-3 px-3 py-2 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none'
                  }
                >
                  {/* the amount and its share move below a name only when they do not fit beside it */}
                  <span className="min-w-0 grow wrap-anywhere">{row.category.name}</span>
                  <span className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-3">
                    <MoneyAmount
                      value={side === 'expense' ? negateTotal(row.amount) : row.amount}
                      currency={data.currency}
                      className="shrink-0 tabular-nums"
                    />
                    <span className="w-12 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
                      {sharePercentText(
                        row.percent,
                        typeof row.amount === 'number' && row.amount > 0,
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
