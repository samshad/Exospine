import { Button } from '@/components/ui/button';
import { cn } from 'cn';
import { useId, useState } from 'react';
import { Link } from 'react-router';

import {
  averageLegend,
  BENCHMARKS_HEADING_TEXT,
  BENCHMARKS_HINT_TEXT,
  hideZeroText,
  inspectName,
  OPEN_TEXT,
  showZeroText,
  THIS_PERIOD_TEXT,
} from '../model/category-texts';
import type { BenchmarkItem, CategoryReportData } from '../model/category-view';

function Bar({ width, colour }: { width: number; colour: string }) {
  return (
    <div className="h-2 w-full rounded-full bg-muted">
      <div
        className="h-2 rounded-full"
        style={{ width: `${String(width)}%`, backgroundColor: colour }}
      />
    </div>
  );
}

function Row({ item, data }: { item: BenchmarkItem; data: CategoryReportData }) {
  const open = data.selected === item.key;
  return (
    <li
      className={cn(
        'relative flex flex-col gap-1 rounded-md border px-3 py-2',
        open && 'border-foreground',
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <button
          type="button"
          aria-pressed={open}
          className="min-w-0 text-left text-sm font-medium break-words outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring"
          onClick={() => {
            data.onToggle(item.key);
          }}
        >
          {item.name}
        </button>
        <p className="flex items-baseline gap-3 text-sm tabular-nums">
          <span>{item.change}</span>
          <Link
            to={item.href}
            aria-label={inspectName(item.name)}
            className="relative z-10 underline-offset-2 hover:underline"
            onClick={data.onInspect}
          >
            {OPEN_TEXT}
          </Link>
        </p>
      </div>
      <Bar width={item.currentWidth} colour={item.colour} />
      <Bar width={item.averageWidth} colour="var(--muted-foreground)" />
      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground tabular-nums">
        <span>{item.currentText}</span>
        <span>{item.averageText}</span>
      </div>
      {open && item.parts.length > 0 && (
        <ul className="flex flex-col gap-0.5 border-t pt-1 text-xs">
          {item.parts.map((part) => (
            <li key={part.key} className="flex justify-between gap-3 tabular-nums">
              <span className="min-w-0 break-words">{part.name}</span>
              <span>{part.amountText}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** The Benchmarks card: every Category this month against its average; zero rows fold away. */
export function BenchmarksList({
  data,
  items,
}: {
  data: CategoryReportData;
  items: readonly BenchmarkItem[];
}) {
  const headingId = useId();
  const [showZero, setShowZero] = useState(false);
  const zero = items.filter((item) => item.zero);
  const shown = showZero ? items : items.filter((item) => !item.zero);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-col gap-1">
        <h3 id={headingId} className="text-base font-medium">
          {BENCHMARKS_HEADING_TEXT}
        </h3>
        <p className="text-sm text-muted-foreground">{BENCHMARKS_HINT_TEXT}</p>
      </div>
      <p className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
        <span>{THIS_PERIOD_TEXT}</span>
        <span>{averageLegend(data.lookBack)}</span>
      </p>
      <ul className="flex flex-col gap-2">
        {shown.map((item) => (
          <Row key={item.key} item={item} data={data} />
        ))}
      </ul>
      {zero.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          className="self-start"
          onClick={() => {
            setShowZero(!showZero);
          }}
        >
          {showZero ? hideZeroText(zero.length, data.month) : showZeroText(zero.length, data.month)}
        </Button>
      )}
    </section>
  );
}
