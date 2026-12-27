import { totalAmountText, useDeviceToday, useFormatting } from '@/components/domain';
import {
  useAcceptNewBalance,
  useAccounts,
  useBooks,
  useCorrectBalance,
  useCountedQuestions,
  useSaveState,
} from '@/db';
import {
  type Account,
  balanceCorrectionEntry,
  accountForCorrection,
  type CivilDate,
  type CountedQuestion,
  type CurrencyInfo,
  formatCivilDate,
  parseEntryId,
  planBalanceCorrection,
  type TotalAmount,
  utcMillis,
} from '@/domain';
import { useCorrectionAnswer } from '@/shared/hooks/use-correction-answer';
import { CORRECTION_FAILED_TEXT } from '@/shared/lib/correction-text';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import { toast } from 'sonner';

export interface CountedStripRow {
  readonly account: Account;
  readonly info: CurrencyInfo;
  readonly question: CountedQuestion;
  readonly today: CivilDate;
}

/** The open questions (#702), one for each Account, in Account order. */
export function useCountedBalanceBanner(): readonly CountedStripRow[] {
  const today = useDeviceToday();
  const questions = useCountedQuestions(today);
  const accounts = useAccounts();
  const { registry } = useFormatting();
  return questions.flatMap((question) => {
    const account = accounts.data?.find(({ id }) => id === question.accountId);
    const found = account && registry.find(account.currency);
    if (account === undefined || !found?.ok) return [];
    return [{ account, info: found.value, question, today }];
  });
}

export interface CountedStripHandle {
  readonly text: string;
  readonly busy: boolean;
  readonly error: string | null;
  readonly keep: () => void;
  readonly useNew: () => void;
}

/** A moved count names the move: no older change brought that question on (#745). */
function stripText(
  name: string,
  { date, was, counted, balanceOnDate }: CountedQuestion,
  amount: (value: number) => string,
): string {
  const day = formatCivilDate(date);
  const kept = amount(counted);
  const now = amount(balanceOnDate);
  return was.date === date
    ? `You counted ${name} on ${day}. Changes dated before then moved the balance on that day from ${kept} to ${now}. Keep ${kept}?`
    : `You moved the count of ${name} from ${formatCivilDate(was.date)} to ${day}. The balance on ${day} is now ${now}, not the ${kept} the count stands for. Keep ${kept} on ${day}?`;
}

/** One question's words and its two answers, saved as a hand-made correction is. */
export function useCountedStrip({
  account,
  info,
  question,
  today,
}: CountedStripRow): CountedStripHandle {
  const { settings } = useFormatting();
  const accounts = useAccounts();
  const books = useBooks();
  const { unsavedCount } = useSaveState();
  const amount = (value: number) => totalAmountText(value, info, { settings });
  const answer = useCorrectionAnswer<TotalAmount>({
    account,
    readAccounts: () => accounts.refetch(),
    amountText: (balance) => totalAmountText(balance, info, { settings }),
    readAgain: () => books.refetch(),
  });
  const correct = useCorrectBalance(answer.late);
  const accept = useAcceptNewBalance(answer.late);

  const keep = () => {
    const id = parseEntryId(newId());
    const { counted, balanceOnDate, date } = question;
    const planned = planBalanceCorrection({ account, balanceOnDate, counted, date, today });
    if (books.data === undefined || !id.ok) return;
    if (!planned.ok || planned.value.kind !== 'correction') {
      toast.error(CORRECTION_FAILED_TEXT, { description: account.name });
      return;
    }
    const entry = balanceCorrectionEntry({
      id: id.value,
      account: accountForCorrection(account, books.data),
      direction: planned.value.direction,
      amount: planned.value.amount,
      occurredOn: date,
      title: '',
      now: utcMillis(deviceNow()),
    });
    answer.run(() =>
      correct.mutateAsync({ entry, seen: balanceOnDate, keep: { question, today } }),
    );
  };

  return {
    text: stripText(account.name, question, amount),
    // A change that waits may change the figures, as for Correct balance.
    busy: answer.press !== 'idle' || unsavedCount > 0 || books.data === undefined,
    error: answer.error,
    keep,
    useNew: () => {
      answer.run(() => accept.mutateAsync({ question, today }));
    },
  };
}
