import { LostLoansNoticeView } from './components/LostLoansNoticeView';
import { useLostLoansNotices } from './hooks/use-lost-loans-notice';

/** The notices on Overview about Installments whose Loan is gone, or is in Recently Deleted. */
export function LostLoansNotice() {
  const { gone, inBin } = useLostLoansNotices();
  return (
    <>
      {gone !== null && <LostLoansNoticeView notice={gone} />}
      {inBin !== null && <LostLoansNoticeView notice={inBin} />}
    </>
  );
}
