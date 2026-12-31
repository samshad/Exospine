import { TitledLoadError } from '@/components/domain/TitledLoadError';
import { HeldHeight } from '@/components/domain/HeldHeight';
import { FiltersPanel, TooLargeNotice, useLoadMoreSentinel } from '@/components/domain';
import { SettingsPageHeader } from '@/components/domain/SettingsPageHeader';
import { SummaryLine } from '@/components/domain/SummaryLine';
import { useReturnFocus } from '@/shared/hooks/use-return-focus';

import type { MonthlyLedgerData } from '../model/ledger-data';
import {
  LEDGER_EMPTY_HINT_TEXT,
  LEDGER_ERROR_TEXT,
  LEDGER_ERROR_TITLE_TEXT,
  LEDGER_KICKER_TEXT,
  LEDGER_TITLE_TEXT,
  ledgerEmptyTitle,
  ledgerHeading,
  ledgerSubtitle,
} from '../model/ledger-texts';
import { LedgerCards } from './LedgerCards';
import { LedgerTable } from './LedgerTable';
import { LedgerToolbar } from './LedgerToolbar';

/** The end of the rows: in view, it asks for the next page. Each layout mounts its own. */
function LedgerEnd({ data }: { data: MonthlyLedgerData }) {
  const end = useLoadMoreSentinel(data.hasMore, data.rows, data.loadMore);
  return <div ref={end} aria-hidden="true" className="h-px" />;
}

/**
 * The Monthly Ledger of every Account: header, toolbar, heading, the lines, then the totals under them
 * (docs/srs/03 §2.6.2). A table on a wide screen, cards on a narrow one.
 */
export function MonthlyLedgerView({ data }: { data: MonthlyLedgerData }) {
  const panelFocus = useReturnFocus();
  const { panel } = data;
  // One Account's tools wait for its name: no download under a wrong file name, none for a lost Account.
  const lost = data.account !== null && (data.status === 'error' || data.account.name === null);
  return (
    <section className="flex flex-col gap-4">
      {data.account === null ? (
        <header className="flex flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {LEDGER_KICKER_TEXT}
          </p>
          <h2 className="text-xl font-semibold">{LEDGER_TITLE_TEXT}</h2>
        </header>
      ) : (
        <SettingsPageHeader
          kicker={LEDGER_KICKER_TEXT}
          title={LEDGER_TITLE_TEXT}
          subtitle={ledgerSubtitle(data.account.name, data.month)}
        />
      )}
      {data.tooLarge && <TooLargeNotice scope={data.scope} filter={data.filter} />}
      {!lost && (
        <>
          <LedgerToolbar
            data={data}
            onOpenFilters={() => {
              panelFocus.remember();
              panel.onOpenChange(true);
            }}
          />
          <FiltersPanel {...panel} onCloseAutoFocus={panelFocus.onCloseAutoFocus} />
        </>
      )}
      <HeldHeight loading={data.status === 'loading'} className="flex flex-col gap-4">
        {data.status === 'error' && (
          <TitledLoadError
            title={LEDGER_ERROR_TITLE_TEXT}
            message={LEDGER_ERROR_TEXT}
            onRetry={data.retry}
          />
        )}
        {data.status === 'ready' && (
          <>
            <h3 className="text-base font-medium">
              {ledgerHeading(data.month, data.count, data.taxOn ? data.basis : null)}
            </h3>
            {data.rows.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-md border px-4 py-12 text-center">
                <p className="font-medium">{ledgerEmptyTitle(data.month)}</p>
                <p className="text-sm text-muted-foreground">{LEDGER_EMPTY_HINT_TEXT}</p>
              </div>
            ) : data.wide ? (
              <LedgerTable
                rows={data.rows}
                taxOn={data.taxOn}
                onOpen={data.openEntry}
                end={<LedgerEnd data={data} />}
              />
            ) : (
              <>
                <LedgerCards
                  rows={data.rows}
                  books={data.books}
                  taxOn={data.taxOn}
                  basis={data.basis}
                  onOpen={data.openEntry}
                />
                <LedgerEnd data={data} />
              </>
            )}
            <SummaryLine rows={data.summary} />
          </>
        )}
      </HeldHeight>
    </section>
  );
}
