import { newEntryId, type TransferWrite, type useSaveTransfer } from '@/db';
import type { Account, CivilDate, Entry, Result, TransferDraft } from '@/domain';
import {
  duplicateTransfer,
  finishScheduledSave,
  isDoneSchedule,
  ok,
  parseEntryId,
  repeatsInSeries,
  type ScheduledSaveField,
  utcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';

import type { TransferFocusKey } from '../model/transfer-editor-data';
import { transferSavedText } from '../model/entry-saved-text';
import type { FormErrors } from '../model/entry-form';
import {
  afterSaveTransferAndAddAnother,
  toTransfer,
  type TransferForm,
} from '../model/transfer-form';
import { layPatches } from '../model/sections/section-run';
import { CONVERT_CLEARS, editFields, TRANSFER_CORE_FIELDS } from './edit-fields';
import { freshEntryIds } from './entry-submit';
import {
  type CheckStep,
  runSave,
  type SaveFlowState,
  saveSections,
  type SubmitBase,
} from './save-flow';

export interface TransferIds {
  id: string;
  pairId: string;
  group: string;
}

export const freshTransferIds = (): TransferIds => ({
  id: newId(),
  pairId: newId(),
  group: newId(),
});

/** A saved Transfer's halves as a new, unsaved draft (Duplicate); null when one cannot be made. */
export function duplicateDraft(
  halves: readonly [Entry, Entry],
  accounts: readonly Account[],
  today: CivilDate,
): TransferDraft | null {
  const draft = duplicateTransfer(halves, accounts, {
    today,
    newId: newEntryId(),
    now: utcMillis(deviceNow()),
  });
  return draft.ok ? draft.value : null;
}

type TransferSubmitDeps = SubmitBase & {
  /** The day the editor opened on: a dated-ahead Save waits, one dated today or earlier is paid. */
  openedOn: CivilDate;
  form: TransferForm;
  ids: TransferIds;
  /** The saved halves, From first, when editing; null on a new Transfer. */
  halves: readonly [Entry, Entry] | null;
  /** The Standard Entry being converted; null otherwise. */
  convert: Entry | null;
  saveTransfer: ReturnType<typeof useSaveTransfer>;
  flow: SaveFlowState<TransferForm, TransferFocusKey>;
  setIds: (ids: TransferIds) => void;
};

/** What a Save writes: both halves, the next occurrence's halves made with them, and the extra columns an edit writes. */
interface ToWrite {
  halves: readonly [Entry, Entry];
  next: readonly Entry[];
  extra: readonly ScheduledSaveField[];
}

function writeOf(deps: TransferSubmitDeps, { halves, next, extra }: ToWrite): TransferWrite {
  const { convert } = deps;
  if (convert !== null) {
    // The half with the Entry's id is updated in place; the other is new.
    const [updated, created] = halves[0].id === convert.id ? halves : [halves[1], halves[0]];
    return {
      kind: 'convert',
      updated,
      created,
      next,
      fields: editFields(TRANSFER_CORE_FIELDS, deps.sections.fields, CONVERT_CLEARS, extra),
    };
  }
  if (deps.halves === null) return { kind: 'create', halves, next };
  return {
    kind: 'edit',
    halves,
    next,
    fields: editFields(TRANSFER_CORE_FIELDS, deps.sections.fields, extra),
  };
}

/** Where Save and Mark paid move focus for each failed core field of a Transfer. */
export const TRANSFER_FOCUS_ORDER: CheckStep<never, TransferFocusKey>['focusOrder'] = [
  ['account', 'from', 3],
  ['toAccount', 'to', 3],
  ['amount', 'amount', 3],
  ['book', 'fromBook', 10],
  ['toBook', 'toBook', 10],
];

/** Both halves as the form holds them, the sections' patch on both; null stops silently (an id that cannot be parsed). */
export function buildTransferHalves(
  deps: Pick<
    TransferSubmitDeps,
    | 'accounts'
    | 'books'
    | 'viewedBook'
    | 'marks'
    | 'currency'
    | 'lookup'
    | 'form'
    | 'ids'
    | 'halves'
    | 'convert'
  >,
  patch: Partial<Entry>,
  now: ReturnType<typeof utcMillis>,
): Result<readonly [Entry, Entry], FormErrors> | null {
  const { currency } = deps;
  const id = parseEntryId(deps.halves?.[0].id ?? deps.ids.id);
  const pairId = parseEntryId(deps.halves?.[1].id ?? deps.ids.pairId);
  if (!id.ok || !pairId.ok || currency === null) return null;
  const built = toTransfer(deps.form, {
    accounts: deps.accounts,
    books: deps.books,
    viewedBook: deps.viewedBook,
    fallbackCurrency: currency,
    currencyOf: (account) => deps.lookup(account) ?? currency,
    id: id.value,
    pairId: pairId.value,
    group: deps.ids.group,
    now,
    halves: deps.halves,
    convert: deps.convert,
    marks: deps.marks,
  });
  // The sections' patch lands on both halves.
  if (!built.ok) return built;
  return ok([layPatches(built.value[0], [patch]), layPatches(built.value[1], [patch])]);
}

/** Builds both halves from the form and writes them in one batch. */
export function submitTransfer(deps: TransferSubmitDeps, addAnother: boolean) {
  const { form, currency } = deps;
  runSave(deps.session, deps.flow, {
    ready: deps.ready && currency !== null,
    build: (patch) => {
      const now = utcMillis(deviceNow());
      const built = buildTransferHalves(deps, patch, now);
      if (!built?.ok) return built;
      const halves = built.value;
      // A Repeating or Subscription Transfer dated today or earlier stays paid and makes its next one (Q8).
      // A stored Entry of a Series has made its next one, or its Series ended: a switch never starts it again.
      const { convert } = deps;
      const inSeries = convert !== null && repeatsInSeries(convert) && convert.seriesId !== null;
      const finished = finishScheduledSave(halves, {
        isNew: deps.halves === null,
        today: deps.openedOn,
        nextIds: inSeries ? [] : freshEntryIds(2),
        nextGroup: newId(),
        now,
        storedWasDoneSchedule: isDoneSchedule(deps.halves?.[0] ?? convert),
      });
      const [out, into] = finished.rows;
      return out === undefined || into === undefined
        ? null
        : ok<ToWrite>({ halves: [out, into], next: finished.next, extra: finished.extraFields });
    },
    focusOrder: TRANSFER_FOCUS_ORDER,
    sections: saveSections(
      deps.sections,
      deps.questions,
      { form: 'transfer', core: form },
      deps.stored,
    ),
    // A Transfer is in no return; a convert takes the saved Entry out of one, whatever the form says.
    filed: () => ({ before: deps.convert === null ? [] : [deps.convert], after: [] }),
    changes: (deps.halves ?? (deps.convert === null ? [] : [deps.convert])).map(({ id }) => id),
    write: (built) => deps.saveTransfer.mutateAsync(writeOf(deps, built)),
    another:
      addAnother && deps.halves === null && deps.convert === null
        ? {
            fresh: afterSaveTransferAndAddAnother(form),
            reset: () => {
              deps.setIds(freshTransferIds());
              deps.sections.next();
            },
          }
        : null,
    closedText: ({ halves: [out, into] }) =>
      transferSavedText(out.bookId, into.bookId, deps.scope, deps.books),
  });
}
