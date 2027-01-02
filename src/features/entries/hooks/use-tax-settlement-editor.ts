import { holdPaymentsOf } from '@/components/domain/held-payments';
import { useBooks, useSaveEntry } from '@/db';
import { TaxSettlementRefusedError, useReadTaxPaidAgain } from '@/db/tax';
import { type Entry, utcMillis } from '@/domain';
import { deviceNow, deviceNowMinutes } from '@/shared/lib/device-clock';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { useState } from 'react';

import type { EditorSectionFrame } from '../components/sections/section-view';
import { openStoredAccount, timeOfDayFromMinutes } from '../model/entry-form-edits';
import { equivalentSection } from '../model/sections/equivalent';
import { editorView } from '../model/entry-editor-mode';
import { filedRowsOfSave } from '../model/filed-question';
import { editorStatus } from '../model/query-status';
import {
  type SettlementErrors,
  type SettlementForm,
  type TaxSettlementEditorData,
  settlementErrors,
  settlementForm,
  settlementRow,
} from '../model/tax-settlement-form';
import { ENTRY_CORE_FIELDS } from './edit-fields';
import { ENTRY_FOCUS_ORDER } from './entry-submit';
import { runSave, type SaveSections } from './save-flow';
import { useDeleteEntryAction } from './use-delete-action';
import { useEntryLookups } from './use-entry-lookups';
import { useOpenedEntry } from './use-held-before';
import { useSavingSession } from './use-saving-session';
import { useTaxSettlementAttachments } from './use-tax-settlement-attachments';

/** A tax payment has no section and is on no return, so a save asks nothing (#706). */
const NO_SECTIONS: SaveSections = {
  list: [],
  validate: () => ({}),
  patch: () => ({}),
  questions: () => [],
  ask: () => Promise.resolve(null),
  askFiled: () => null,
};

/** Container for the editor of a saved tax payment or refund (#706). `opened`: the row as last read. */
export function useTaxSettlementEditor(
  opened: Entry,
  onClose: () => void,
): { data: TaxSettlementEditorData; frame: EditorSectionFrame } {
  const { query, loaded } = useOpenedEntry(opened.id);
  const stored = loaded ?? opened;
  const lookups = useEntryLookups(stored.currency);
  const { marks, accounts, mainCurrency, accountList, today } = lookups;
  const books = useBooks();
  const saveEntry = useSaveEntry();
  const readPaid = useReadTaxPaidAgain();
  const [edits, setEdits] = useState<Partial<SettlementForm>>({});
  const [errors, setErrors] = useState<SettlementErrors>({});
  const [focusRequest, setFocusRequest] = useState<{
    field: 'amount' | 'date' | 'account' | 'equivalent';
    tick: number;
  } | null>(null);

  const known = lookups.registry.find(stored.currency);
  const currency = known.ok ? known.value : null;
  const start =
    currency === null ? null : settlementForm(stored, currency, marks, lookups.optionalInfo);
  const form = start === null ? null : { ...start, ...edits };
  // The Account it sits on stays shown even once closed.
  const pickerAccounts = openStoredAccount(accountList, stored);
  const view = editorView(stored, accountList, undefined);
  const { ctx } = lookups.contexts(currency, pickerAccounts);
  const attachmentsState = useTaxSettlementAttachments({ stored, view, ctx });
  const dirty =
    (start !== null &&
      Object.entries(edits).some(([key, value]) =>
        key === 'equivalent'
          ? equivalentSection.dirty(value as SettlementForm['equivalent'], start.equivalent)
          : start[key as keyof SettlementForm] !== value,
      )) ||
    attachmentsState.dirty;
  const session = useSavingSession(onClose, dirty, { ids: [stored.id], readAgain: query.refetch });
  const change = (patch: Partial<SettlementForm>) => {
    if (!session.locked()) setEdits((current) => ({ ...current, ...patch }));
  };

  const save = () => {
    runSave<SettlementForm, Entry, 'amount' | 'date' | 'account' | 'category' | 'book'>(
      session,
      {
        setErrors,
        setEdits,
        setBaseline: setEdits,
        requestFocus: (field) => {
          if (field === 'amount' || field === 'date' || field === 'account') {
            setFocusRequest((current) => ({ field, tick: (current?.tick ?? 0) + 1 }));
          }
        },
        onAddedAnother: () => undefined,
      },
      {
        ready: form !== null && currency !== null && !view.readOnly,
        build: () => {
          if (form === null || currency === null) return null;
          const built = settlementRow(form, stored, {
            accounts: accountList,
            books: books.data ?? [],
            currency,
            marks,
            now: utcMillis(deviceNow()),
            currencyByCode: lookups.optionalInfo,
          });
          // Not in the focus order both editors share, so it asks for the focus itself.
          if (!built.ok && built.error.equivalent !== undefined) {
            setFocusRequest((current) => ({ field: 'equivalent', tick: (current?.tick ?? 0) + 1 }));
          }
          return built;
        },
        focusOrder: ENTRY_FOCUS_ORDER,
        sections: NO_SECTIONS,
        filed: (entry) => filedRowsOfSave(stored, entry, []),
        changes: [stored.id],
        // The write takes its own fields only; these are not read for a tax payment.
        // The filing is held while the edit waits, so its window offers no old amount (#706).
        write: (entry) => {
          const attachments = attachmentsState.changes();
          const write = saveEntry.mutateAsync({
            entry,
            next: [],
            learned: null,
            isNew: false,
            fields: ENTRY_CORE_FIELDS,
            ...(attachments === null ? {} : { attachments }),
          });
          return holdPaymentsOf([stored], write, readPaid);
        },
        another: null,
        closedText: () => 'Entry saved',
        refusedText: (error) => {
          if (!(error instanceof TaxSettlementRefusedError)) return null;
          // Read again, so that what is gone shows as gone.
          void accounts.refetch();
          void books.refetch();
          void query.refetch();
          const problems = error.problems.filter((problem) => problem !== 'entry-gone');
          return Object.values(settlementErrors(problems))[0] ?? null;
        },
      },
    );
  };

  const remove = useDeleteEntryAction(session.run, stored, [], () => null);

  const status = editorStatus(
    foldQueryStatus([accounts, books, mainCurrency, query]),
    currency !== null,
  );

  return {
    data: {
      /** Deleted meanwhile, as of a Standard Entry that is gone. */
      loadFailed:
        status === 'error' || (query.isSuccess && query.data === null && !session.shown.saving),
      ready: status === 'ready',
      view,
      form,
      currency,
      accounts: pickerAccounts,
      today,
      errors,
      focusRequest,
      equivalent:
        stored.equivalentAmount === null || currency === null
          ? null
          : { choices: lookups.choices, mainCurrency: mainCurrency.data ?? currency.code },
      change,
      editTime: () => {
        change({ timeOfDay: timeOfDayFromMinutes(deviceNowMinutes()) });
      },
      restoreOriginalDate: () => {
        change({ occurredOn: stored.occurredOn, timeOfDay: stored.timeOfDay });
      },
      save,
      delete: remove,
      ...session.shown,
    },
    frame: attachmentsState.frameFor(session.locked),
  };
}
