import { runSave, useFormatting, useOpenedOnToday } from '@/components/domain';
import { openedRow } from '@/components/domain/held-rows';
import {
  useAccounts,
  useAccountUsage,
  useBooks,
  useCreateAccount,
  useMainCurrency,
  useSaveState,
  saveKeys,
} from '@/db';
import {
  type Account,
  DEFAULT_ACCOUNT_ID,
  isCurrencyLocked,
  orderCurrencies,
  type AccountId,
  parseAccountId,
  parseCurrencyCode,
  parseEntryId,
  type UsageCounts,
  utcMillis,
} from '@/domain';
import { useWaitingSession } from '@/shared/hooks/use-waiting-session';
import { deviceNow } from '@/shared/lib/device-clock';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { saveFailedText } from '@/shared/lib/manage-row-texts';
import { newId } from '@/shared/lib/new-id';
import { useState } from 'react';

import type { AccountEditorData, FocusRequest } from '../model/account-editor-data';
import {
  type AccountErrors,
  type AccountForm,
  buildAccount,
  formFromAccount,
  initialNewForm,
  isFormDirty,
} from '../model/account-form';
import { duplicateTitle } from '../model/account-messages';
import { checkBalance, startingEntry } from '../model/starting-balance';
import { useAccountUpdate } from './use-account-update';

interface PendingSave {
  readonly account: Account;
  readonly counted: number | null;
}

const ownKeys = (id: AccountId) => [saveKeys.account(id), saveKeys.accountUpdate(id)];

/** Container for the Account editor: loads lists, owns the form, saves, then closes. */
export function useAccountEditor(onClose: () => void, editId?: string): AccountEditorData {
  const { registry, marks } = useFormatting();
  const editing = editId !== undefined;
  const parsedId = editing ? parseAccountId(editId) : null;
  const accounts = useAccounts();
  const usage = useAccountUsage(parsedId?.ok === true ? parsedId.value : DEFAULT_ACCOUNT_ID);
  const books = useBooks();
  const mainCurrency = useMainCurrency();
  const create = useCreateAccount();
  const [newAccountId] = useState(() => newId());
  const [newEntryId] = useState(() => newId());
  const { today, openedOn } = useOpenedOnToday();
  const [edits, setEdits] = useState<Partial<AccountForm>>({});
  const update = useAccountUpdate();
  const [errors, setErrors] = useState<AccountErrors>({});
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [pending, setPending] = useState<PendingSave | null>(null);

  const stored: Account | null =
    parsedId?.ok === true
      ? (accounts.data?.find((account) => account.id === parsedId.value) ?? null)
      : null;
  const queries = [
    accounts,
    books,
    mainCurrency,
    ...(editing && parsedId?.ok === true ? [usage] : []),
  ];
  const loadFailed =
    editing &&
    (parsedId?.ok !== true || (accounts.isSuccess && stored === null) || accounts.isError);
  const status: AccountEditorData['status'] = foldQueryStatus(queries);

  const start =
    stored === null
      ? initialNewForm(mainCurrency.data ?? null, openedOn)
      : formFromAccount(stored, openedOn);
  const form: AccountForm = { ...start, ...edits };
  const isClosed = stored?.isClosed === true;
  const dirty = !isClosed && isFormDirty(form, start);
  const session = useWaitingSession(
    onClose,
    dirty,
    useSaveState().unsavedCount,
    openedRow(editId, accounts.refetch),
    { keys: ownKeys(stored?.id ?? (newAccountId as AccountId)), edits },
  );
  const usageCounts: UsageCounts = stored === null ? {} : (usage.data ?? {});

  const requestFocus = (field: FocusRequest['field']) => {
    setFocusRequest((current) => ({ field, tick: (current?.tick ?? 0) + 1 }));
  };

  const write = (account: Account, counted: number | null) => {
    const failedText = saveFailedText(account.name);
    if (stored === null) {
      const entryId = parseEntryId(newEntryId);
      const starting = entryId.ok
        ? startingEntry(account, counted, form.asOf, {
            id: entryId.value,
            now: utcMillis(deviceNow()),
            today,
          })
        : null;
      const send = () => create.mutateAsync({ account, starting });
      runSave(session, send, failedText);
    } else update(session, account, failedText);
  };

  const code = parseCurrencyCode(form.currency);
  const found = code.ok ? registry.find(code.value) : null;
  const currencyInfo = found?.ok === true ? found.value : null;

  const save = () => {
    if (status !== 'ready' || session.submitting.current || isClosed) return;
    const built = buildAccount(form, {
      accounts: accounts.data ?? [],
      stored,
      newId: newAccountId,
    });
    const balance =
      stored === null
        ? checkBalance(form, currencyInfo, today, marks)
        : { ok: true as const, counted: null };
    const problems = {
      ...(built.ok ? {} : built.errors),
      ...(balance.ok ? {} : balance.errors),
    };
    const first = (['name', 'last4', 'balance', 'asOf'] as const).find((field) => problems[field]);
    if (first !== undefined || !built.ok || !balance.ok) {
      setErrors(problems);
      if (first) requestFocus(first);
      return;
    }
    setErrors({});
    if (built.duplicate !== null) setPending({ account: built.account, counted: balance.counted });
    else write(built.account, balance.counted);
  };

  return {
    mode: isClosed ? 'info' : editing ? 'edit' : 'new',
    loadFailed,
    status,
    today,
    form,
    errors,
    currencyChoices: orderCurrencies(
      registry.all(),
      (accounts.data ?? []).map((account) => account.currency),
      mainCurrency.data,
    ),
    currencyLocked: isCurrencyLocked(usageCounts),
    books: books.data ?? [],
    focusRequest,
    change: (patch) => {
      setEdits((current) => ({ ...current, ...patch }));
      setErrors((current) => {
        const next = { ...current };
        if ('name' in patch) delete next.name;
        if ('last4' in patch) delete next.last4;
        if ('balanceText' in patch || 'currency' in patch) delete next.balance;
        if ('asOf' in patch) delete next.asOf;
        return next;
      });
    },
    save,
    duplicate: {
      open: pending !== null,
      title: pending === null ? '' : duplicateTitle(pending.account.name, pending.account.currency),
      cancel: () => {
        setPending(null);
      },
      addAnyway: () => {
        if (pending === null) return;
        setPending(null);
        write(pending.account, pending.counted);
      },
    },
    ...session.shown,
  };
}
