import type { WatchedRow } from '../model/watch-categories';
import { WATCHED_CARD_TITLE } from '../model/watch-categories';

/**
 * The watched Categories, each with its average per finished period (stories 105, 106). The heading
 * is the button that opens the panel; its click area covers the whole card, so a tap anywhere opens it.
 */
export function WatchedCategoriesCard({
  rows,
  onOpen,
}: {
  rows: readonly WatchedRow[];
  onOpen: () => void;
}) {
  return (
    <section className="relative flex w-full flex-col gap-2 rounded-lg border p-3 hover:bg-accent/40">
      <h2 className="text-base font-semibold">
        <button
          type="button"
          onClick={onOpen}
          className="text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
        >
          {WATCHED_CARD_TITLE}
        </button>
      </h2>
      <ul aria-label={WATCHED_CARD_TITLE} className="flex flex-col gap-1.5">
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm"
          >
            <span className="min-w-0 font-medium break-words">{row.name}</span>
            <span className="text-muted-foreground">{row.average}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
