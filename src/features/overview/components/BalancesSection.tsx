import { MoneyAmount } from '@/components/domain';
import { Link } from 'react-router';

import { type BalancesData, CURRENCY_NOTE } from '../model/balances';

/** The Balances heading, its "Accounts →" link, and the currency tiles. */
export function BalancesSection({ data }: { data: BalancesData | null }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-xl font-semibold">Balances</h2>
        <Link to="/accounts" className="text-sm font-medium text-primary hover:underline">
          Accounts →
        </Link>
      </div>
      {data?.emptyText != null && (
        <p className="text-sm wrap-anywhere text-muted-foreground">{data.emptyText}</p>
      )}
      {data !== null && data.tiles.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {data.tiles.map((tile) => (
            <li key={tile.currency} className="flex flex-col gap-1 rounded-md border p-4">
              {tile.tags.length > 0 && (
                <p className="flex flex-wrap gap-1.5">
                  {tile.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground"
                    >
                      {tag}
                    </span>
                  ))}
                </p>
              )}
              <MoneyAmount
                value={tile.amount}
                currency={tile.currency}
                compact
                className="text-2xl font-semibold break-words"
              />
              <p className="text-sm text-muted-foreground">{tile.countText}</p>
            </li>
          ))}
        </ul>
      )}
      {data?.showNote === true && <p className="text-xs text-muted-foreground">{CURRENCY_NOTE}</p>}
    </section>
  );
}
