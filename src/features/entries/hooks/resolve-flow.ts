import { announceResolution } from '@/components/domain';
import { holdEntries } from '@/components/domain/held-entries';
import { useResolve, useUndoResolution } from '@/db';
import type { EntryEditField, ResolveInput } from '@/db';
import {
  type CivilDate,
  type CurrencyInfo,
  editorPaidOn,
  type Entry,
  nextDueDate,
  type NumberMarks,
  payFailedText,
  planResolution,
  refusedText,
  resolvedText,
  RESOLUTION_FIELDS,
  SKIP_FAILED_TEXT,
  type ResolutionBlockContext,
  type ResolveAction,
  repeatsInSeries,
  resolutionBlock,
  resolutionOutcome,
  utcMillis,
  formatAmount,
  isInstallment,
  ok,
  type Result,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import { RefusedSaveError } from '@/shared/lib/refused-save';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { toast } from 'sonner';

import type { EntryFocusKey } from '../model/entry-editor-data';
import type { EntryForm, FormErrors } from '../model/entry-form';
import { amountQuestion, keepSchedule } from '../model/sections/resolution';
import type { TransferFocusKey } from '../model/transfer-editor-data';
import type { TransferForm } from '../model/transfer-form';
import { editFields, ENTRY_CORE_FIELDS, TRANSFER_CORE_FIELDS } from './edit-fields';
import { buildEntryRow, ENTRY_FOCUS_ORDER, freshEntryIds, type submitEntry } from './entry-submit';
import {
  type CheckStep,
  checkAndBuild,
  type SaveFlowState,
  type SaveSections,
  saveSections,
} from './save-flow';
import { type LoanResolve, payInstallmentFromEditor, useLoanResolve } from './resolve-loan';
import { buildTransferHalves, TRANSFER_FOCUS_ORDER, type submitTransfer } from './transfer-submit';
import type { SavingSession } from './use-saving-session';

export type EntrySubmitDeps = Parameters<typeof submitEntry>[0];
export type TransferSubmitDeps = Parameters<typeof submitTransfer>[0];

/** What the resolution of one Entry or Transfer needs from its editor. */
interface ResolveDeps<Form, Focus extends string> {
  step: CheckStep<readonly Entry[], Focus>;
  flow: SaveFlowState<Form, Focus>;
  session: SavingSession;
  form: 'entry' | 'transfer';
  /** The saved row, or a Transfer's two halves From first. */
  stored: readonly Entry[];
  sectionFields: readonly EntryEditField[];
  block: ResolutionBlockContext;
  currency: CurrencyInfo;
  marks: NumberMarks;
  /** The day the editor opened on: the Mark-paid date when the Date field is after it (story 22). */
  openedOn: CivilDate;
  ask: SaveSections['ask'];
  resolve: ReturnType<typeof useResolve>;
  undo: ReturnType<typeof useUndoResolution>;
  loan: LoanResolve;
}

/**
 * Mark paid, Receive or Skip from the open editor: Save's checks (without the Schedule's), the
 * archived-record refusal, the amount question, then the edits and the resolution in one write,
 * which asks first about a filed return. A payment that changed nothing says so.
 */
async function resolveFromEditor<Form, Focus extends string>(
  deps: ResolveDeps<Form, Focus>,
  action: ResolveAction,
) {
  const { stored, session } = deps;
  const first = stored[0];
  if (first === undefined || session.locked()) return;
  const built = checkAndBuild(deps.flow, deps.step, {
    scheduleChecks: false,
    loanChecks: !isInstallment(first),
  });
  if (built === null) return;
  const edited = keepSchedule(built, stored);
  const block = resolutionBlock(edited, deps.block);
  // A Closed Account's entry is read-only, so its bar never shows; only the other reasons have a text.
  if (block === 'account-closed') return;
  if (block !== null) {
    toast(refusedText(action, block));
    return;
  }
  const [editedFirst] = edited;
  if (
    action === 'pay' &&
    editedFirst !== undefined &&
    payInstallmentFromEditor(deps, first, editedFirst)
  ) {
    return;
  }
  const amount = edited[0]?.amount ?? first.amount;
  const changed = amount !== first.amount;
  let fromNowOn = false;
  if (action === 'pay' && changed && repeatsInSeries(first) && nextDueDate(first) !== null) {
    const answers = await deps.ask([
      {
        id: 'resolution',
        question: amountQuestion(deps.form, formatAmount(amount, deps.currency, deps.marks)),
      },
    ]);
    // Closing the question writes nothing and keeps every edit.
    if (answers === null) return;
    fromNowOn = answers.resolution === true;
  }
  // `planned` are the saved rows, so "Only this one" leaves their amounts for the next occurrence.
  const plan = planResolution(edited, {
    action,
    paidOn: editorPaidOn(edited[0]?.occurredOn ?? first.occurredOn, deps.openedOn),
    amount: changed ? amount : null,
    fromNowOn,
    planned: stored,
    nextIds: freshEntryIds(edited.length),
    nextGroup: first.transferGroup === null ? null : newId(),
    now: utcMillis(deviceNow()),
  });
  const input: ResolveInput = {
    plans: [plan],
    fields: editFields(
      deps.form === 'entry' ? ENTRY_CORE_FIELDS : TRANSFER_CORE_FIELDS,
      deps.sectionFields,
      RESOLUTION_FIELDS,
    ),
  };
  session.run(
    () =>
      // Caught on the write alone: an error after it must not say that nothing was changed.
      holdEntries(stored, deps.resolve.mutateAsync(input)).catch((error: unknown) => {
        // A Skip that failed in storage stays quiet; a refused one is never tried again, so it is said.
        if (action === 'pay') toastIfNotKept(error, payFailedText(1, first.direction));
        else if (error instanceof RefusedSaveError) toastIfNotKept(error, SKIP_FAILED_TEXT);
        throw error;
      }),
    (result) => {
      announceResolution(resolutionOutcome(action, first.direction, result), (written) =>
        deps.undo.mutateAsync([written]),
      );
    },
    (error) => {
      const failedText = action === 'pay' ? payFailedText(1, first.direction) : SKIP_FAILED_TEXT;
      session.wait(error, {
        close: true,
        // A kept write gives back no result, so its toast has no Undo.
        landed: () => toast(resolvedText(action, first.direction)),
        refused: (reason) => {
          deps.flow.setErrors({ general: reason ?? failedText });
        },
      });
    },
  );
}

/** The built row or rows as the list a resolution works on; null stops silently. */
function rowsOf<Built>(
  built: Result<Built, FormErrors> | null,
  list: (built: Built) => readonly Entry[],
): Result<readonly Entry[], FormErrors> | null {
  if (!built?.ok) return built;
  return ok(list(built.value));
}

/** What each editor adds to the shared resolution deps. */
type Own<Form, Focus extends string> = Omit<
  ResolveDeps<Form, Focus>,
  'resolve' | 'undo' | 'loan' | 'ask' | 'sectionFields' | 'marks' | 'openedOn'
>;

interface Shared {
  sections: EntrySubmitDeps['sections'];
  questions: EntrySubmitDeps['questions'];
  marks: NumberMarks;
  openedOn: CivilDate;
}

/** The resolve action from an editor's own deps; null while there is nothing saved to resolve. */
function useResolveAction<Form, Focus extends string>(
  shared: Shared,
  own: Own<Form, Focus> | null,
): ((action: ResolveAction) => void) | null {
  const resolve = useResolve();
  const undo = useUndoResolution();
  const loan = useLoanResolve(own?.stored[0] ?? null);
  if (own === null) return null;
  return (action) => {
    void resolveFromEditor(
      {
        ...own,
        sectionFields: shared.sections.fields,
        marks: shared.marks,
        openedOn: shared.openedOn,
        ask: (list) => shared.questions.ask(list),
        resolve,
        undo,
        loan,
      },
      action,
    );
  };
}

/** The Entry editor's resolve action; null while there is no saved Entry to resolve. */
export function useEntryResolve(deps: EntrySubmitDeps) {
  const { stored, currency } = deps;
  const own: Own<EntryForm, EntryFocusKey> | null =
    stored === null || currency === null
      ? null
      : {
          step: {
            ready: deps.ready && deps.mode !== 'closed',
            build: (patch) =>
              rowsOf(buildEntryRow(deps, patch, utcMillis(deviceNow())), (row) => [row]),
            focusOrder: ENTRY_FOCUS_ORDER,
            sections: saveSections(
              deps.sections,
              deps.questions,
              { form: 'entry', core: deps.form },
              stored,
            ),
          },
          flow: deps.flow,
          session: deps.session,
          form: 'entry',
          stored: [stored],
          block: { accounts: deps.accounts, books: deps.books, categories: deps.categories },
          currency,
        };
  return useResolveAction(deps, own);
}

/** The Transfer editor's resolve action; null while there is no saved Transfer to resolve. */
export function useTransferResolve(deps: TransferSubmitDeps) {
  const { halves, currency } = deps;
  const own: Own<TransferForm, TransferFocusKey> | null =
    halves === null || deps.convert !== null || currency === null
      ? null
      : {
          step: {
            ready: deps.ready,
            build: (patch) =>
              rowsOf(buildTransferHalves(deps, patch, utcMillis(deviceNow())), (halves) => halves),
            focusOrder: TRANSFER_FOCUS_ORDER,
            sections: saveSections(
              deps.sections,
              deps.questions,
              { form: 'transfer', core: deps.form },
              deps.stored,
            ),
          },
          flow: deps.flow,
          session: deps.session,
          form: 'transfer',
          stored: halves,
          block: { accounts: deps.accounts, books: deps.books, categories: [] },
          currency,
        };
  return useResolveAction(deps, own);
}
