import { SelectField } from '@/components/domain';
import { PresetPeriodPicker } from '@/components/domain/period/PresetPeriodPicker';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SelectGroup, SelectItem, SelectLabel } from '@/components/ui/select';
import {
  type CompareKind,
  type ReportPeriod,
  type ReportPeriodContext,
  swappedBooks,
  swappedPeriods,
} from '@/domain';
import { useId } from 'react';

import type { CompareBookSide, CompareData } from '../model/compare-view';
import type { ReportViewsData } from '../model/report-view-options';
import {
  BOOKS_KIND_TEXT,
  COMPARE_KIND_TEXT,
  PERIODS_KIND_TEXT,
  SIDE_A_TEXT,
  SIDE_B_TEXT,
  SWAP_BOOKS_TEXT,
  SWAP_PERIODS_TEXT,
} from '../model/report-view-texts';

const KINDS: readonly { value: CompareKind; label: string }[] = [
  { value: 'periods', label: PERIODS_KIND_TEXT },
  { value: 'books', label: BOOKS_KIND_TEXT },
];

function PeriodSide({
  title,
  value,
  onChange,
  ctx,
  onCycleStartDay,
}: {
  title: string;
  value: ReportPeriod;
  onChange: (next: ReportPeriod) => void;
  ctx: Omit<ReportPeriodContext, 'today'>;
  onCycleStartDay: (day: number) => Promise<unknown>;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col gap-1">
      <h3 id={id} className="text-sm font-medium">
        {title}
      </h3>
      <PresetPeriodPicker
        value={value}
        onChange={onChange}
        ctx={ctx}
        onCycleStartDay={onCycleStartDay}
      />
    </div>
  );
}

function BookSide({
  title,
  side,
  onChange,
}: {
  title: string;
  side: CompareBookSide;
  onChange: (value: string) => void;
}) {
  const plain = side.options.filter((option) => option.group === undefined);
  const groups = [...new Set(side.options.flatMap((option) => option.group ?? []))];
  const item = (option: CompareBookSide['options'][number]) => (
    <SelectItem key={option.value} value={option.value}>
      <span className="min-w-0 wrap-anywhere">{option.label}</span>
    </SelectItem>
  );
  return (
    <div className="min-w-0 [&_[data-slot=select-value]]:line-clamp-none! [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:wrap-anywhere [&_button]:h-auto! [&_button]:py-1.5 [&_button]:text-left [&_button]:whitespace-normal!">
      <SelectField label={title} placeholder={title} value={side.value} onValueChange={onChange}>
        {plain.map(item)}
        {groups.map((group) => (
          <SelectGroup key={group}>
            <SelectLabel>{group}</SelectLabel>
            {side.options.filter((option) => option.group === group).map(item)}
          </SelectGroup>
        ))}
      </SelectField>
    </div>
  );
}

/**
 * Compare's controls (rule 14): the kind switch (only while a Business Book exists), the two sides
 * and Swap. Below 640 px side A, side B, then Swap; from 640 px the sides sit side by side (D47).
 */
export function CompareSides({
  views,
  compare,
  ctx,
  onCycleStartDay,
}: {
  views: ReportViewsData;
  compare: CompareData;
  ctx: Omit<ReportPeriodContext, 'today'>;
  onCycleStartDay: (day: number) => Promise<unknown>;
}) {
  const { settings, onView } = views;
  const { sides } = compare;
  const periods = compare.kind === 'periods';
  const pickBook = (side: 'bookA' | 'bookB') => (value: string) => {
    const next = compare.bookSides[side === 'bookA' ? 'a' : 'b'].options.find(
      (option) => option.value === value,
    );
    if (next) onView({ ...settings, [side]: next.value });
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {compare.kindChoice && (
        <SegmentedControl
          label={COMPARE_KIND_TEXT}
          options={KINDS}
          value={compare.kind}
          onChange={(compareKind) => {
            onView({ ...settings, compareKind });
          }}
        />
      )}
      <div className="grid min-w-0 grid-cols-1 gap-3 min-[640px]:grid-cols-2">
        {periods ? (
          <>
            <PeriodSide
              title={SIDE_A_TEXT}
              value={sides.periodA}
              onChange={(periodA) => {
                onView({ ...settings, periodA });
              }}
              ctx={ctx}
              onCycleStartDay={onCycleStartDay}
            />
            <PeriodSide
              title={SIDE_B_TEXT}
              value={sides.periodB}
              onChange={(periodB) => {
                onView({ ...settings, periodB });
              }}
              ctx={ctx}
              onCycleStartDay={onCycleStartDay}
            />
          </>
        ) : (
          <>
            <BookSide title={SIDE_A_TEXT} side={compare.bookSides.a} onChange={pickBook('bookA')} />
            <BookSide title={SIDE_B_TEXT} side={compare.bookSides.b} onChange={pickBook('bookB')} />
          </>
        )}
      </div>
      <Button
        variant="outline"
        className="w-full min-w-0 whitespace-normal"
        onClick={() => {
          onView(periods ? swappedPeriods(settings, sides) : swappedBooks(settings, sides));
        }}
      >
        {periods ? SWAP_PERIODS_TEXT : SWAP_BOOKS_TEXT}
      </Button>
      {compare.notes.map((note) => (
        <p key={note} className="min-w-0 text-sm wrap-anywhere text-muted-foreground">
          {note}
        </p>
      ))}
    </div>
  );
}
