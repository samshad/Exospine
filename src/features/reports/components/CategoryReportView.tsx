import { TitledLoadError } from '@/components/domain/TitledLoadError';
import { HeldHeight } from '@/components/domain/HeldHeight';
import { TooLargeNotice } from '@/components/domain';
import { ALL_BOOKS_SCOPE } from '@/domain';
import { Button } from '@/components/ui/button';
import { DOWNLOAD_CSV_TEXT } from '@/shared/lib/common-texts';
import { DownloadIcon } from 'lucide-react';

import {
  CATEGORY_BODY_TEXT,
  CATEGORY_ERROR_TEXT,
  CATEGORY_ERROR_TITLE_TEXT,
  CATEGORY_KICKER_TEXT,
  CATEGORY_TITLE_TEXT,
  emptyHint,
  emptyTitle,
} from '../model/category-texts';
import type { CategoryReportData } from '../model/category-view';
import { BenchmarksList } from './BenchmarksList';
import { CategoryDetail } from './CategoryDetail';
import { CategoryTiles } from './CategoryTiles';
import { CategoryToolbar } from './CategoryToolbar';
import { ShareCard } from './ShareCard';

/** The Category report: header, controls, tiles, share card, then the Benchmarks (docs/srs/03 §2.6.4). */
export function CategoryReportView({ data }: { data: CategoryReportData }) {
  const { view } = data;
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {CATEGORY_KICKER_TEXT}
          </p>
          <h2 className="text-xl font-semibold">{CATEGORY_TITLE_TEXT}</h2>
          <p className="text-sm text-muted-foreground">{CATEGORY_BODY_TEXT}</p>
        </div>
        <Button type="button" variant="outline" onClick={data.download}>
          <DownloadIcon aria-hidden="true" />
          {DOWNLOAD_CSV_TEXT}
        </Button>
      </header>
      <CategoryToolbar data={data} />
      <HeldHeight loading={data.status === 'loading'} className="flex flex-col gap-4">
        {data.status === 'error' && (
          <TitledLoadError
            title={CATEGORY_ERROR_TITLE_TEXT}
            message={CATEGORY_ERROR_TEXT}
            onRetry={data.retry}
          />
        )}
        {data.empty && (
          <div className="flex flex-col items-center gap-2 rounded-md border px-4 py-12 text-center">
            <p className="font-medium">{emptyTitle(data.kind)}</p>
            <p className="text-sm text-muted-foreground">
              {emptyHint(data.kind, data.month, data.lookBack)}
            </p>
          </div>
        )}
        {view !== null && (
          <>
            {view.tooLarge && <TooLargeNotice scope={ALL_BOOKS_SCOPE} />}
            <CategoryTiles tiles={view.tiles} />
            <ShareCard data={data} slices={view.slices} total={view.total} />
            <BenchmarksList data={data} items={view.items} />
            {data.detail !== null && (
              <CategoryDetail key={data.detail.key} data={data} detail={data.detail} />
            )}
          </>
        )}
      </HeldHeight>
    </section>
  );
}
