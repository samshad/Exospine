import { HeldHeight } from '@/components/domain/HeldHeight';
import { LoadError, TooLargeNotice } from '@/components/domain';
import { ALL_BOOKS_SCOPE, EMPTY_FILTER } from '@/domain';
import { SettingsPageHeader } from '@/components/domain/SettingsPageHeader';
import { useId } from 'react';

import type { AccountYearData } from '../model/account-year-data';
import {
  ANNUAL_CURVE_TEXT,
  FUTURE_YEAR_HINT_TEXT,
  futureYearTitle,
  NO_ACCOUNTS_HINT_TEXT,
  NO_ACCOUNTS_TITLE_TEXT,
  YEAR_ERROR_TEXT,
  YEAR_LEDGER_SUBTITLE_TEXT,
  YEAR_LEDGER_TITLE_TEXT,
} from '../model/account-year-texts';
import { LEDGER_ERROR_TITLE_TEXT } from '../model/ledger-texts';
import { AccountYearChart, AccountYearStats } from './AccountYearChart';
import { AccountYearTable } from './AccountYearTable';
import { AccountYearToolbar } from './AccountYearToolbar';

function Notice({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md border px-4 py-12 text-center">
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

/**
 * One Account's year: header (the standalone page only), toolbar, chart card, stats, then the monthly
 * table (docs/srs/03 §2.6.3). Nothing here edits; a closed Account reads the same.
 */
export function AccountYearView({
  data,
  standalone,
}: {
  data: AccountYearData;
  standalone: boolean;
}) {
  const statsId = useId();
  const { stats, account } = data;
  return (
    <section className="flex flex-col gap-4">
      {standalone && (
        <SettingsPageHeader
          kicker={ANNUAL_CURVE_TEXT}
          title={YEAR_LEDGER_TITLE_TEXT}
          subtitle={YEAR_LEDGER_SUBTITLE_TEXT}
        />
      )}
      {/* No dates: the opening balance counts the years before. */}
      {data.tooLarge && account !== null && (
        <TooLargeNotice
          scope={ALL_BOOKS_SCOPE}
          filter={{ ...EMPTY_FILTER, accountIds: [account.id] }}
        />
      )}
      {data.noAccounts ? (
        <Notice title={NO_ACCOUNTS_TITLE_TEXT} hint={NO_ACCOUNTS_HINT_TEXT} />
      ) : data.status === 'error' ? (
        <div className="flex flex-col gap-2 rounded-md border px-4 py-6">
          <p className="font-medium">{LEDGER_ERROR_TITLE_TEXT}</p>
          <LoadError message={YEAR_ERROR_TEXT} onRetry={data.retry} />
        </div>
      ) : (
        <>
          <AccountYearToolbar data={data} />
          <HeldHeight loading={data.status === 'loading'} className="flex flex-col gap-4">
            {data.status === 'ready' && data.future && (
              <Notice title={futureYearTitle(data.year)} hint={FUTURE_YEAR_HINT_TEXT} />
            )}
            {data.status === 'ready' && stats !== null && account !== null && (
              <>
                <AccountYearChart data={data} stats={stats} describedBy={statsId} />
                <AccountYearStats stats={stats} id={statsId} />
                {data.laterNote !== null && (
                  <p className="text-sm text-muted-foreground">{data.laterNote}</p>
                )}
                <AccountYearTable
                  caption={stats.subtitle}
                  rows={data.rows}
                  currency={account.currency}
                />
              </>
            )}
          </HeldHeight>
        </>
      )}
    </section>
  );
}
