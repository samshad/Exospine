import { CHART_TYPE_OPTIONS } from '@/components/domain/charts/chart-texts';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useId, useState } from 'react';
import { Link } from 'react-router';

import type { CategoryDetailView } from '../model/category-detail';
import { HISTORY_TEXT, insideTitle, moreText, VIEW_ENTRIES_TEXT } from '../model/category-texts';
import type { CategoryReportData } from '../model/category-view';
import { CategoryHistoryChart } from './CategoryHistoryChart';

const SHOWN_PARTS = 5;

/** The selected Category: amount and share, Monthly History against the average, and what is inside it. */
export function CategoryDetail({
  data,
  detail,
}: {
  data: CategoryReportData;
  detail: CategoryDetailView;
}) {
  const headingId = useId();
  const [all, setAll] = useState(false);
  const shown = all ? detail.parts : detail.parts.slice(0, SHOWN_PARTS);
  const hidden = detail.parts.length - shown.length;
  const colour = data.view?.items.find((item) => item.key === detail.key)?.colour ?? 'currentColor';
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={headingId} className="text-base font-medium break-words">
            {detail.name}
          </h3>
          <p className="text-sm text-muted-foreground tabular-nums">{detail.summary}</p>
        </div>
        <Button asChild variant="outline">
          <Link to={detail.href} onClick={data.onInspect}>
            {VIEW_ENTRIES_TEXT}
          </Link>
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h4 className="text-sm font-medium">{HISTORY_TEXT}</h4>
        <SegmentedControl
          label={HISTORY_TEXT}
          options={CHART_TYPE_OPTIONS}
          value={data.history}
          onChange={data.onHistory}
        />
      </div>
      <CategoryHistoryChart history={detail.history} kind={data.history} colour={colour} />
      {detail.parts.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-medium wrap-anywhere">{insideTitle(detail.name)}</h4>
          <ul className="flex flex-col gap-0.5 text-sm">
            {shown.map((part) => (
              <li key={part.key} className="flex justify-between gap-3 tabular-nums">
                <span className="min-w-0 break-words">{part.name}</span>
                <span>{part.amountText}</span>
              </li>
            ))}
          </ul>
          {hidden > 0 && (
            <Button
              type="button"
              variant="ghost"
              className="self-start"
              onClick={() => {
                setAll(true);
              }}
            >
              {moreText(hidden)}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
