import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DOWNLOAD_CSV_TEXT, EXPORTING_CSV_TEXT } from '@/shared/lib/common-texts';
import { DownloadIcon } from 'lucide-react';
import { useState } from 'react';

import type { TaxReportCsv } from '../model/tax-report-data';
import { ENTRIES_TEXT, FIGURES_TEXT } from '../model/tax-report-texts';

/**
 * "Download CSV" with its two files; disabled until the reads are ready. While exporting it is only
 * `aria-disabled` and opens nothing, so that it keeps the keyboard focus.
 */
export function TaxDownloadMenu({ csv }: { csv: TaxReportCsv }) {
  const { figures, entries } = csv;
  const [open, setOpen] = useState(false);
  const exporting = entries.busy && !figures.busy;
  // A closing menu still takes a click until its animation ends: a double click makes one file.
  const once = (download: () => void) => () => {
    if (open) download();
  };
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next && !entries.busy);
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="aria-disabled:opacity-50"
          disabled={figures.busy}
          aria-disabled={exporting ? true : undefined}
        >
          <DownloadIcon aria-hidden="true" />
          {exporting ? EXPORTING_CSV_TEXT : DOWNLOAD_CSV_TEXT}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={once(figures.download)}>{FIGURES_TEXT}</DropdownMenuItem>
        <DropdownMenuItem onSelect={once(entries.download)}>{ENTRIES_TEXT}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
