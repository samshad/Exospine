import { DeleteAction, DetailHeader, LoadError, MoneyAmount } from '@/components/domain';
import { Button } from '@/components/ui/button';
import type { Loan, TotalAmount } from '@/domain';
import { LOAN_LOAD_FAILED_TEXT } from '@/domain/loans/loan-pay-text';
import type { LoadState } from '@/shared/lib/load-status';
import { LOAN_TEXT } from '@/shared/lib/common-texts';

import type { LoanArchiveData } from '../model/loan-archive-form';
import type { LoanDeleteData } from '../model/loan-delete-text';
import type { LoanDetailBody } from '../model/loan-detail';
import type { LoanFaultNoticeText } from '../model/loan-fault-text';
import { FORGIVE_TITLE_TEXT } from '../model/forgive-form';
import { loanActionWords } from '../model/loan-action-text';
import {
  NO_ENTRIES_TEXT,
  ORIGINAL_LOAN_TEXT,
  RECORD_PAYMENT_TEXT,
  UNDATED_TEXT,
} from '../model/loan-text';
import { DetailHero } from './DetailHero';
import { ArchiveToggleButton } from './EditorTopActions';
import { LinkedEntries, type LinkedEntriesData } from './LinkedEntries';
import { LoanBanner } from './LoanBanner';
import { LoanActionDialogs } from './LoanActionDialogs';
import { LoanFaultNotice } from './LoanFaultNotice';
import type { LoanRepairData } from './LoanRepairChoice';
import { LoanHeaderActions } from './LoanHeaderActions';
import { RespreadButton } from './RespreadButton';

function ForgiveButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="outline" onClick={onClick}>
      {FORGIVE_TITLE_TEXT}
    </Button>
  );
}

export interface LoanDetailData extends LoadState {
  readonly body: LoanDetailBody;
  readonly ranOut: boolean;
  /** What is left that no waiting Installment plans; null for none. */
  readonly undated: TotalAmount | null;
  /** What is stored wrong on the Loan; null for nothing, or while that is not read. */
  readonly faultNotice: LoanFaultNoticeText | null;
  /** The ways out of a doubled Loan; null when none is safe. */
  readonly repair: LoanRepairData | null;
  /** An unsettled, unarchived Loan takes a payment. */
  readonly canPay: boolean;
  readonly onPay: () => void;
  /** A Flexible, unarchived Loan takes more. */
  readonly canMore: boolean;
  readonly onMore: () => void;
  /** An unsettled, unarchived Loan can be forgiven. */
  readonly canForgive: boolean;
  readonly onForgive: () => void;
  /** Only Installments Loans (open, unarchived) offer "Respread". */
  readonly respread: { offered: boolean; saving: boolean; onRespread: () => void };
  readonly onToggle: () => void;
  readonly list: LinkedEntriesData;
  readonly archive: LoanArchiveData;
  readonly remove: LoanDeleteData;
}

/** One Loan: title and Edit, hero with metrics, the ran-out banner or the line for a part with no due date, and the Entries linked to it (stories 77 to 80). */
export function LoanDetailView({ loan, data }: { loan: Loan; data: LoanDetailData }) {
  const { body, archive, remove } = data;
  // srs 03 §2.5.8: "Restore" leads the header; Delete and Archive close it, as in the editor.
  const toggle = archive.offered && (
    <ArchiveToggleButton
      saving={archive.busy}
      archived={archive.archived}
      onArchiveToggle={archive.toggle}
    />
  );
  return (
    <div className="flex flex-col gap-4">
      <DetailHeader
        kicker={LOAN_TEXT}
        titleClassName="text-2xl font-semibold break-words"
        title={loan.name}
        actions={
          <LoanHeaderActions
            loanId={loan.id}
            lead={archive.archived && toggle}
            more={
              <>
                {data.canMore && (
                  <Button type="button" variant="outline" onClick={data.onMore}>
                    {loanActionWords('more', loan.direction).title}
                  </Button>
                )}
                {data.respread.offered && (
                  <RespreadButton
                    saving={data.respread.saving}
                    onRespread={data.respread.onRespread}
                  />
                )}
                {data.canForgive && <ForgiveButton onClick={data.onForgive} />}
                {data.canPay && (
                  <Button type="button" onClick={data.onPay}>
                    {RECORD_PAYMENT_TEXT}
                  </Button>
                )}
                <DeleteAction variant="outline" disabled={archive.busy} onDelete={remove.run} />
                {!archive.archived && toggle}
              </>
            }
          />
        }
      />
      <LoanActionDialogs archive={archive} remove={remove} />
      {data.status === 'error' && (
        <LoadError message={LOAN_LOAD_FAILED_TEXT} onRetry={data.retry} />
      )}
      {data.faultNotice && (
        <LoanFaultNotice loanId={loan.id} notice={data.faultNotice} repair={data.repair} />
      )}
      {data.ranOut && (
        <LoanBanner
          left={body.left}
          currency={loan.currency}
          onAddPayment={data.onPay}
          actions={data.canForgive && <ForgiveButton onClick={data.onForgive} />}
        />
      )}
      {data.undated !== null && (
        <p className="min-w-0 text-sm wrap-anywhere">
          <MoneyAmount value={data.undated} currency={loan.currency} />
          {UNDATED_TEXT}
        </p>
      )}
      <DetailHero
        name={loan.name}
        currency={loan.currency}
        headlineLabel={body.hero.label}
        lead={body.hero.lead}
        targetLabel={ORIGINAL_LOAN_TEXT}
        targetAmount={body.original}
        ratio={body.ratio}
        badges={[]}
        markerRatio={null}
        metrics={body.metrics}
        onToggle={data.onToggle}
      />
      <LinkedEntries
        data={data.list}
        empty={<p className="text-sm text-muted-foreground">{NO_ENTRIES_TEXT}</p>}
      />
    </div>
  );
}
