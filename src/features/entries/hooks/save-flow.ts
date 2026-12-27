import { heldEntries } from '@/components/domain/held-entries';
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import { isSwitchNotMade } from '@/db';
import type {
  Account,
  Book,
  BookScope,
  CurrencyInfo,
  Entry,
  EntryId,
  FiledVerb,
  GuardedEntry,
  LoanId,
  NumberMarks,
  Result,
} from '@/domain';
import { NOT_SAVED_TEXT } from '@/shared/lib/common-texts';
import { RefusedSaveError } from '@/shared/lib/refused-save';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import type { Dispatch, SetStateAction } from 'react';
import { toast } from 'sonner';

import type { FormErrors } from '../model/entry-form';
import type { FiledRows } from '../model/filed-question';
import type {
  SectionAnswers,
  SectionCore,
  SectionErrors,
  SectionId,
} from '../model/sections/section-model';
import { firstErrorFocus, layPatches } from '../model/sections/section-run';
import type { EditorSections } from './use-editor-sections';
import type { SavingSession } from './use-saving-session';
import type { useSectionQuestions } from './use-section-questions';

/** Asks before a write that changes a filed return; null when it changes none. */
export type AskFiled = (
  verb: FiledVerb,
  before: readonly GuardedEntry[],
  after: readonly GuardedEntry[],
) => Promise<boolean> | null;

/** The sections' questions and the filed-return one, asked in the same slot. */
export type EditorQuestions = ReturnType<typeof useSectionQuestions> & { askFiled: AskFiled };

/** What both editors' submit steps read: the lookups, the session and the sections. */
export interface SubmitBase {
  ready: boolean;
  currency: CurrencyInfo | null;
  accounts: readonly Account[];
  books: readonly Book[];
  viewedBook: Book | undefined;
  scope: BookScope;
  marks: NumberMarks;
  lookup: (account: Account) => CurrencyInfo | undefined;
  session: SavingSession;
  sections: EditorSections;
  questions: EditorQuestions;
  /** The saved Entry (or half) the form started from; null on a new one. */
  stored: Entry | null;
}

/** What the save flow asks of the form's sections: check, patch and question (each Save, not each render). */
export interface SaveSections {
  list: readonly { id: SectionId; row: number; place: number }[];
  /** Checks every section but `skip`'s (a resolution leaves the Schedule's checks out). */
  validate: (skip?: readonly SectionId[]) => Record<string, SectionErrors>;
  /** The sections' fields laid together; a later section wins a field. */
  patch: (answers: SectionAnswers) => Partial<Entry>;
  questions: () => ReturnType<EditorSections['questions']>;
  ask: ReturnType<typeof useSectionQuestions>['ask'];
  askFiled: AskFiled;
}

/**
 * The sections as the save flow uses them. Call it only once the editor's lookups have loaded
 * (the `ready` of the step): until then the sections check and patch nothing.
 */
export function saveSections(
  sections: EditorSections,
  questions: EditorQuestions,
  core: SectionCore,
  stored: Entry | null,
): SaveSections {
  return {
    list: sections.list,
    validate: (skip) => sections.validate(core, skip),
    patch: (answers) => layPatches<Partial<Entry>>({}, sections.patches(core, answers)),
    questions: () => sections.questions(core, stored),
    ask: (list) => questions.ask(list),
    askFiled: questions.askFiled,
  };
}

/** What an editor hands the shared save flow: its form setters. */
export interface SaveFlowState<Form, Focus extends string> {
  setErrors: Dispatch<SetStateAction<FormErrors>>;
  setEdits: Dispatch<SetStateAction<Partial<Form>>>;
  setBaseline: Dispatch<SetStateAction<Partial<Form>>>;
  /** Every editor has an amount, which Save & add another refocuses. */
  requestFocus: (field: Focus | SectionId | 'amount') => void;
  /** Runs once "Save & add another" has saved: the address's held amount is used up. */
  onAddedAnother: () => void;
}

/** What the checks need of a step: Save and the editor's resolution share them. */
export interface CheckStep<Built, Focus extends string> {
  /** False stops everything before anything is built. */
  ready: boolean;
  /** The thing to write with the sections' `patch` laid on, or the form errors; null stops silently (an id that cannot be parsed). */
  build: (patch: Partial<Entry>) => Result<Built, FormErrors> | null;
  /** The core fields' error and focus targets with their form row (03 §2.3.2), in tab order. */
  focusOrder: readonly (readonly [errorField: keyof FormErrors, focusField: Focus, row: number])[];
  sections: SaveSections;
}

export interface SaveStep<Form, Built, Focus extends string> extends CheckStep<Built, Focus> {
  write: (built: Built) => Promise<unknown>;
  /** The stored Entries it changes: another editor of one waits until the write is settled. */
  changes: readonly EntryId[];
  /**
   * The Loan whose next Installment the write takes, else null: the save waits while a payment of
   * it is held, and holds it itself until it is surely settled (#700).
   */
  takes?: (built: Built) => LoanId | null;
  /** The Entries before and after the write, for the filed-return question. */
  filed: (built: Built) => FiledRows;
  /** Save & add another: the fresh form to start from and the reset of its ids; null closes. */
  another: { fresh: Partial<Form>; reset: () => void } | null;
  /** The toast after a save that closes the editor. */
  closedText: (built: Built) => string;
  /** Why a write was refused for good by a rule of its own (a Loan's); null for any other error. */
  refusedText?: (error: unknown) => string | null;
}

/**
 * Checks the core form and the sections and builds: shows every error, focuses the first failing
 * control and returns null when anything fails; clears the errors and returns the built value
 * otherwise. `scheduleChecks: false` leaves the Schedule section's own checks out; `loanChecks: false` the Loan
 * section's (Mark paid on an Installment, which the Loan page locks against edits).
 */
export function checkAndBuild<Form, Built, Focus extends string>(
  flow: SaveFlowState<Form, Focus>,
  step: CheckStep<Built, Focus>,
  options: { scheduleChecks: boolean; loanChecks?: boolean },
): Built | null {
  if (!step.ready) return null;
  const { sections } = step;
  const skip = [
    ...(options.scheduleChecks ? [] : (['schedule'] as const)),
    ...(options.loanChecks === false ? (['loan'] as const) : []),
  ];
  const problems = sections.validate(skip.length === 0 ? undefined : skip);
  const invalid = Object.keys(problems).length > 0;
  // A section's patch is built from a valid slice only; with a problem the build just finds the core errors.
  const built = step.build(invalid ? {} : sections.patch({}));
  if (built === null) return null;
  if (!built.ok || invalid) {
    showErrors(flow, step, built.ok ? {} : built.error, problems);
    return null;
  }
  flow.setErrors({});
  return built.value;
}

/**
 * The save pipeline both editors share: check the core form and the sections, ask the sections'
 * questions, build, ask when a filed return would change, write through the session, then add
 * another or close with a toast.
 */
export function runSave<Form, Built, Focus extends string>(
  session: SavingSession,
  flow: SaveFlowState<Form, Focus>,
  step: SaveStep<Form, Built, Focus>,
) {
  if (session.locked()) return;
  const { sections } = step;
  const built = checkAndBuild(flow, step, { scheduleChecks: true });
  if (built === null || loanIsHeld(step.takes?.(built) ?? null)) return;
  const questions = sections.questions();
  if (questions.length === 0) {
    askThenWrite(session, flow, step, built);
    return;
  }
  // Back or close writes nothing; every edit stays and the dialog gives focus back to the editor.
  void sections.ask(questions).then((answers) => {
    if (answers === null) return;
    const answered = step.build(sections.patch(answers));
    if (answered === null) return;
    if (answered.ok) askThenWrite(session, flow, step, answered.value);
    else showErrors(flow, step, answered.error, {});
  });
}

/** Asks on the Entry as it will be saved; "Go back" writes nothing and keeps every edit. */
function askThenWrite<Form, Built, Focus extends string>(
  session: SavingSession,
  flow: SaveFlowState<Form, Focus>,
  step: SaveStep<Form, Built, Focus>,
  value: Built,
) {
  const { before, after } = step.filed(value);
  const asked = step.sections.askFiled('save', before, after);
  if (asked === null) {
    write(session, flow, step, value);
    return;
  }
  void asked.then((yes) => {
    if (yes) write(session, flow, step, value);
  });
}

/** Shows every error and focuses the first failing control (core and sections by their row). */
function showErrors<Form, Built, Focus extends string>(
  flow: SaveFlowState<Form, Focus>,
  step: CheckStep<Built, Focus>,
  coreErrors: FormErrors,
  problems: Record<string, SectionErrors>,
) {
  flow.setErrors(coreErrors);
  const target = firstErrorFocus(
    step.focusOrder.map(([errorField, key, row]) => ({
      key,
      row,
      failed: Boolean(coreErrors[errorField]),
    })),
    step.sections.list.map((item) => ({ ...item, failed: item.id in problems })),
  );
  if (target === null) return;
  const field =
    step.focusOrder.find(([, key]) => key === target)?.[1] ??
    step.sections.list.find((item) => item.id === target)?.id;
  if (field !== undefined) flow.requestFocus(field);
}

/** Asked at the press and again at the write, which may come before the button is off. */
const loanIsHeld = (loanId: LoanId | null) =>
  loanId !== null && heldLoanActions.holdsAny([`pay:${loanId}`]);

function write<Form, Built, Focus extends string>(
  session: SavingSession,
  flow: SaveFlowState<Form, Focus>,
  step: SaveStep<Form, Built, Focus>,
  value: Built,
) {
  const { another } = step;
  const landed = () => {
    if (another !== null) {
      flow.setEdits(another.fresh);
      flow.setBaseline(another.fresh);
      another.reset();
      flow.onAddedAnother();
      flow.requestFocus('amount');
      toast('Entry saved');
      return;
    }
    toast(step.closedText(value));
  };
  const loanId = step.takes?.(value) ?? null;
  if (loanIsHeld(loanId)) return;
  const send = () => {
    const written = step.write(value);
    return loanId === null ? written : heldLoanActions.hold([`pay:${loanId}`], written);
  };
  session.run(
    // A switch that was not made ends the editor as a save does, and says why: its Entry is not
    // there to switch any more (#700).
    () =>
      heldEntries.hold(step.changes, send()).then(
        () => null,
        (error: unknown) => {
          if (error instanceof RefusedSaveError && isSwitchNotMade(error)) return error.reason;
          throw error;
        },
      ),
    (notMade) => {
      if (notMade === null) landed();
      else toast.error(notMade);
    },
    (error) => {
      const refused = (reason: string | null, close: () => void) => {
        if (reason === null || !isSwitchNotMade(error)) {
          flow.setErrors({ general: reason ?? NOT_SAVED_TEXT });
          return;
        }
        close();
        toast.error(reason);
      };
      // The Save Tracker keeps retrying it: the editor waits, and ends as the save does.
      if (session.wait(error, { close: another === null, landed, refused })) return;
      const isRefused = error instanceof RefusedSaveError;
      const reason = isRefused ? error.reason : (step.refusedText?.(error) ?? NOT_SAVED_TEXT);
      if (!session.left.current) flow.setErrors({ general: reason });
      else if (isRefused) toastIfNotKept(error, NOT_SAVED_TEXT);
      else toast.error(reason);
    },
    { close: another === null ? 'after' : 'stay-open' },
  );
}
