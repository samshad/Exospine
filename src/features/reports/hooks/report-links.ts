import { periodParam } from '@/components/domain/period/period-param';
import { type CivilDate, periodOf } from '@/domain';

/** The Monthly Ledger of one Account for `month`: `/reports/ledger/<id>?month=` in the one month codec. */
export const accountLedgerPath = (accountId: string, month: CivilDate, today: CivilDate): string =>
  `/reports/ledger/${accountId}?month=${periodParam(periodOf('month', month), today)}`;
