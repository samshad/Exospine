import { HeldHeight } from '@/components/domain/HeldHeight';
import { LoadError, TooLargeNotice } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { PeriodPicker } from '@/components/domain/period/PeriodPicker';
import type { PeriodPickerState } from '@/components/domain/period/use-period-picker';
import { SettingsPageHeader } from '@/components/domain/SettingsPageHeader';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { isSummaryEmpty } from '@/domain';
import { DOWNLOAD_CSV_TEXT, OVERVIEW_TEXT, SUMMARY_TEXT } from '@/shared/lib/common-texts';
import { DownloadIcon } from 'lucide-react';

import type { SummaryData, SummaryMode } from '../model/summary-data';
import {
  INCOME_EXPENSES_MODE_TEXT,
  NET_TOTAL_TEXT,
  SUMMARY_EMPTY_TEXT,
  SUMMARY_EMPTY_TITLE_TEXT,
  SUMMARY_ERROR_TEXT,
  SUMMARY_ERROR_TITLE_TEXT,
  SUMMARY_MODE_TEXT,
  SUMMARY_SUBTITLE_TEXT,
  WAITING_NOTE_TEXT,
} from '../model/summary-texts';
import { SummaryBlock } from './SummaryBlock';
import { SummaryChips } from './SummaryChips';

const MODE_OPTIONS: readonly { value: SummaryMode; label: string }[] = [
  { value: 'income-expense', label: INCOME_EXPENSES_MODE_TEXT },
  { value: 'net', label: NET_TOTAL_TEXT },
];

/** What sits under the switch: the error, the empty message, or the blocks and the note. */
function SummaryBody({ data }: { data: SummaryData }) {
  if (data.status === 'error') {
    return (
      <div className="flex flex-col gap-2 rounded-md border px-4 py-6">
        <h2 className="font-medium">{SUMMARY_ERROR_TITLE_TEXT}</h2>
        <LoadError message={SUMMARY_ERROR_TEXT} onRetry={data.retry} />
      </div>
    );
  }
  if (data.status !== 'ready') return null;
  if (isSummaryEmpty(data.blocks)) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-md border px-4 py-12 text-center">
        <p className="font-medium">{SUMMARY_EMPTY_TITLE_TEXT}</p>
        <p className="text-sm text-muted-foreground">{SUMMARY_EMPTY_TEXT}</p>
      </div>
    );
  }
  return (
    <>
      {data.blocks.map((block) => (
        <SummaryBlock key={block.currency} block={block} mode={data.mode} />
      ))}
      {data.showNote && <p className="text-sm text-muted-foreground">{WAITING_NOTE_TEXT}</p>}
    </>
  );
}

/**
 * Summary (docs/srs/03 §2.6.7): header, period picker, Account and Category chips, the headline
 * switch, one block per currency, then the note on Overdue.
 */
export function SummaryView({ picker, data }: { picker: PeriodPickerState; data: SummaryData }) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <SettingsPageHeader
        kicker={OVERVIEW_TEXT}
        title={SUMMARY_TEXT}
        subtitle={SUMMARY_SUBTITLE_TEXT}
        actions={
          data.status === 'ready' && (
            <Button type="button" variant="outline" onClick={data.download}>
              <DownloadIcon aria-hidden="true" />
              {DOWNLOAD_CSV_TEXT}
            </Button>
          )
        }
      />
      {data.tooLarge && <TooLargeNotice scope={data.scope} filter={data.filter} />}
      <PeriodPicker picker={picker} />
      <SummaryChips accounts={data.accounts} categories={data.categories} />
      <SegmentedControl
        label={SUMMARY_MODE_TEXT}
        options={MODE_OPTIONS}
        value={data.mode}
        onChange={data.onMode}
      />
      <HeldHeight loading={data.status === 'loading'} className="flex min-w-0 flex-col gap-4">
        <SummaryBody data={data} />
      </HeldHeight>
    </section>
  );
}
