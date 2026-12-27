import type { ReactNode } from 'react';

import { OverviewHeader } from './OverviewHeader';

/**
 * The Overview page: a strip slot, the header, then the main and side columns. One column below
 * 992 px (main, then side); from 992 px the strip and header span the top and the columns sit side
 * by side. An empty slot takes no room.
 */
export function OverviewView({
  header,
  strip,
  main,
  side,
}: {
  header: { dateText: string; scopeLine: string | null };
  strip: ReactNode;
  main: ReactNode;
  side: ReactNode;
}) {
  return (
    <section className="grid w-full grid-cols-1 gap-6 min-[992px]:grid-cols-[minmax(0,62fr)_minmax(0,38fr)]">
      <div className="min-w-0 empty:hidden min-[992px]:col-span-2">{strip}</div>
      <div className="min-w-0 min-[992px]:col-span-2">
        <OverviewHeader dateText={header.dateText} scopeLine={header.scopeLine} />
      </div>
      <div className="flex min-w-0 flex-col gap-6 empty:hidden">{main}</div>
      <div className="flex min-w-0 flex-col gap-6 empty:hidden">{side}</div>
    </section>
  );
}
