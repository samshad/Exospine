import { AccountPicker } from '@/components/domain/AccountPicker';
import { YearStepper } from '@/components/domain/YearStepper';
import { Button } from '@/components/ui/button';
import { DOWNLOAD_CSV_TEXT } from '@/shared/lib/common-texts';
import { DownloadIcon } from 'lucide-react';

import type { AccountYearData } from '../model/account-year-data';
import { SELECT_ACCOUNT_TEXT } from '../model/account-year-texts';

/** Account picker (closed Accounts included), year stepper and Download CSV; wraps on a narrow screen, never scrolls sideways. */
export function AccountYearToolbar({ data }: { data: AccountYearData }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <AccountPicker
        withClosed
        label={SELECT_ACCOUNT_TEXT}
        accounts={data.accounts}
        value={data.account?.id ?? null}
        onChange={data.onAccount}
      />
      <YearStepper
        year={data.year}
        from={data.range.from}
        to={data.range.to}
        onPick={data.onYear}
      />
      <Button type="button" variant="outline" onClick={data.download}>
        <DownloadIcon aria-hidden="true" />
        {DOWNLOAD_CSV_TEXT}
      </Button>
    </div>
  );
}
