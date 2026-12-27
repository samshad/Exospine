import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { startOnDialog } from '@/components/ui/start-on-dialog';
import { useId } from 'react';

import type { CustomReportData } from '../model/custom-report-data';
import { CLEAR_ALL_TEXT, REPORT_FILTERS_TEXT, showEntriesText } from '../model/custom-report-texts';
import { hasBookSection, panelSubtitle } from '../model/report-panel';
import { ReportFilterGroups } from './ReportFilterGroups';

function ClearAll({ data, className }: { data: CustomReportData; className?: string }) {
  return (
    <Button type="button" variant="ghost" className={className} onClick={data.panel.onClearAll}>
      {CLEAR_ALL_TEXT}
    </Button>
  );
}

/** The groups and Clear all, disabled with the rest of the controls until the start is written (rule 8). */
function PanelGroups({ data }: { data: CustomReportData }) {
  return (
    <fieldset disabled={!data.editable} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
      <ReportFilterGroups data={data} />
      <ClearAll data={data} className="self-start" />
    </fieldset>
  );
}

/**
 * The Report Filters panel (story 6 to 12, rule 14): beside the results on a wide screen, a
 * full-height sheet on a phone whose bottom button shows how many Entries match. No Apply or Cancel.
 */
export function ReportFiltersPanel({ data }: { data: CustomReportData }) {
  const { panel } = data;
  const titleId = useId();
  const subtitle = panelSubtitle(panel.taxOn, hasBookSection(panel.books));
  if (data.wide) {
    if (!data.panelOpen) return null;
    return (
      <aside
        aria-labelledby={titleId}
        className="grid w-80 min-w-0 shrink-0 content-start gap-4 self-start"
      >
        <div className="grid gap-1">
          <h2 id={titleId} className="font-semibold">
            {REPORT_FILTERS_TEXT}
          </h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <PanelGroups data={data} />
      </aside>
    );
  }
  const noMatch = panel.count === 0;
  return (
    <Sheet open={panel.sheetOpen} onOpenChange={panel.onSheetOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        onOpenAutoFocus={startOnDialog}
        className="h-dvh max-h-dvh gap-0"
      >
        <SheetHeader>
          <SheetTitle>{REPORT_FILTERS_TEXT}</SheetTitle>
          <SheetDescription>{subtitle}</SheetDescription>
        </SheetHeader>
        <fieldset
          disabled={!data.editable}
          className="m-0 grid min-h-0 min-w-0 flex-1 content-start gap-4 overflow-y-auto border-0 px-4 pt-0 pb-4"
        >
          <ReportFilterGroups data={data} />
          <ClearAll data={data} className="justify-self-start" />
        </fieldset>
        <div className="border-t p-4">
          <SheetClose asChild>
            <Button
              type="button"
              className="w-full aria-disabled:opacity-50"
              aria-disabled={noMatch ? true : undefined}
            >
              {showEntriesText(panel.count, panel.marks)}
            </Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
