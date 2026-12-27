import { useFormatting, useOpenedOnToday } from '@/components/domain';
import { useAccountBalanceOn, useBooks, useCountMatched, useSaveState } from '@/db';
import {
  type Account,
  accountForCorrection,
  formatCivilDate,
  isTooLarge,
  parseEntryId,
  utcMillis,
} from '@/domain';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';
import { toast } from 'sonner';

import type { CorrectBalanceData } from '../model/correct-balance-data';
import {
  checkCorrection,
  correctionDifference,
  correctionNegative,
  type CorrectionErrors,
  type CorrectionForm,
} from '../model/correct-balance';
import { buildCorrectionEntry } from '../model/correction-entry';
import { useCorrectionSave } from './use-correction-save';

/** An ordinary save is over sooner, so its sentence would only flash. */
const WAITING_LINE_MS = 500;

/** Container for the Correct balance dialog: reads the balance on the date, saves one Entry a press. */
export function useCorrectBalanceDialog(
  account: Account,
  onClose: () => void,
): CorrectBalanceData | null {
  const { registry, marks } = useFormatting();
  const { today, openedOn } = useOpenedOnToday();
  const [form, setForm] = useState<CorrectionForm>({
    text: '',
    negative: null,
    title: '',
    date: openedOn,
  });
  const [errors, setErrors] = useState<CorrectionErrors>({});
  const balance = useAccountBalanceOn(account.id, form.date);
  const books = useBooks();
  const countMatched = useCountMatched();
  const { unsavedCount, failedSinceIdle } = useSaveState();
  const { press, error, clearError, save } = useCorrectionSave(account, onClose, () =>
    Promise.all([balance.refetch(), books.refetch()]),
  );
  // Any change that waits may change the balance shown here, so the next press waits for it.
  const isWaiting = press !== 'idle' || unsavedCount > 0;
  const [hasWaited] = useDebouncedValue(isWaiting, WAITING_LINE_MS);
  const waitingLine = failedSinceIdle ? 'retrying' : 'saving';
  const [typedIn, setTypedIn] = useState(account.currency);
  // An amount counted in one Currency is no amount in another, however the Currency changed.
  if (typedIn !== account.currency) {
    setTypedIn(account.currency);
    setForm((current) => ({ ...current, text: '', negative: null }));
    setErrors(({ counted: _dropped, ...rest }) => rest);
  }
  const found = registry.find(account.currency);
  if (!found.ok) return null;
  const info = found.value;
  const balanceOnDate = balance.data ?? null;
  // A too-large balance takes the no-balance path: no check, Save disabled.
  const counted = balanceOnDate !== null && !isTooLarge(balanceOnDate) ? balanceOnDate : null;
  const canSave = counted !== null && books.data !== undefined && !isWaiting;

  const submit = () => {
    const id = parseEntryId(newId());
    if (counted === null || books.data === undefined || !canSave || !id.ok) return;
    clearError();
    const checked = checkCorrection({ form, account, info, balanceOnDate: counted, today, marks });
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    const { plan } = checked;
    if (plan.kind === 'matches') {
      void countMatched({ accountId: account.id, countedOn: form.date, seen: counted, today });
      onClose();
      guardSecondPress();
      toast('Balance already matches');
      return;
    }
    const entry = buildCorrectionEntry({
      id: id.value,
      account: accountForCorrection(account, books.data),
      plan,
      occurredOn: form.date,
      title: form.title,
      now: utcMillis(deviceNow()),
    });
    save(entry, counted, info);
  };

  return {
    accountName: account.name,
    currency: account.currency,
    form,
    today,
    balanceLabel: form.date === today ? 'Balance now' : `Balance on ${formatCivilDate(form.date)}`,
    balanceOnDate,
    negative: correctionNegative(form, counted ?? 0, account.type),
    difference:
      counted === null ? null : correctionDifference(form, info, counted, account.type, marks),
    errors,
    saveError: error,
    canSave,
    waiting: isWaiting && hasWaited ? waitingLine : null,
    unsavedCount,
    change: (patch) => {
      clearError();
      setForm((current) => ({ ...current, ...patch }));
      setErrors((current) => {
        const next = { ...current };
        if ('text' in patch || 'negative' in patch) delete next.counted;
        if ('date' in patch) delete next.date;
        return next;
      });
    },
    submit,
    cancel: () => {
      if (press !== 'saving') onClose();
    },
  };
}
