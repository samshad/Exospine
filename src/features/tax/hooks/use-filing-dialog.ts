import { errorMessage } from '@/db';
import { useSaveTaxFiling } from '@/db/tax';
import {
  type Book,
  type BookId,
  checkTaxFilingDraft,
  type CivilDate,
  type FiledFigures,
  filingNote,
  type TaxFiling,
  type TaxFilingId,
  utcMillis,
  type UtcMillis,
} from '@/domain';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { deviceNow } from '@/shared/lib/device-clock';
import { refusable } from '@/shared/lib/refusable';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  BOOK_ARCHIVED_TEXT,
  BOOK_GONE_TEXT,
  FILING_GONE_TEXT,
  filingDateRefusedText,
  saveFailedText,
} from '../model/filing-texts';

/** Everything one opening of the dialog holds; taken in the click and never moved. */
export type FilingOpening = {
  readonly period: Pick<TaxFiling, 'periodStart' | 'periodEnd'>;
  /** The "Covers:" line; null with one business Book in total. */
  readonly covers: string | null;
  readonly today: CivilDate;
} & (
  | {
      readonly mode: 'new';
      readonly id: TaxFilingId;
      /** When the window was opened: every press saves the same `createdAt`. */
      readonly openedAt: UtcMillis;
      readonly bookId: BookId | null;
      /** What the filing will keep; null when the figures are too large. */
      readonly figures: FiledFigures | null;
    }
  /** The date and the note of `filing` can change, and its figures when `offered`. */
  | {
      readonly mode: 'edit';
      readonly filing: TaxFiling;
      /** Tells the filing from its twins (`filingMark`); null when it has none. */
      readonly which: string | null;
      /** Today's figures, when the person may keep them in place of the old ones. */
      readonly offered: FiledFigures | null;
    }
);

/** A save that answered without writing; `saved` never is one. */
type Refused = 'already-filed' | 'book-gone' | 'book-archived' | 'filing-gone';
const refusal = refusable<Refused>();

const REFUSED_TOASTS = {
  'book-gone': BOOK_GONE_TEXT,
  'book-archived': BOOK_ARCHIVED_TEXT,
  'filing-gone': FILING_GONE_TEXT,
} as const;

/** The form and the save of the dialog that marks a period as filed, or edits a filing. */
export function useFilingDialog(
  opening: FilingOpening,
  books: readonly Book[],
  onClose: () => void,
) {
  const { period, today } = opening;
  const editing = opening.mode === 'edit' ? opening.filing : null;
  const { mutateAsync } = useSaveTaxFiling();
  const session = useEditorSession(onClose, false);
  const [filedOn, setFiledOn] = useState(editing?.filedOn ?? today);
  const [note, setNote] = useState(editing?.note ?? '');
  const [dateError, setDateError] = useState<string | null>(null);
  const [alreadyFiled, setAlreadyFiled] = useState(false);
  const [keepToday, setKeepToday] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const save = () => {
    if (session.submitting.current) return;
    setAlreadyFiled(false);
    const { periodStart, periodEnd } = period;
    const bookId = opening.mode === 'new' ? opening.bookId : opening.filing.bookId;
    const isNew = opening.mode === 'new';
    const draft = { periodStart, periodEnd, bookId, filedOn, note };
    const problems = checkTaxFilingDraft(draft, { today, books, isNew });
    if (problems.includes('archived-book')) {
      toast.error(BOOK_ARCHIVED_TEXT);
      return;
    }
    if (problems.includes('filed-on')) {
      setDateError(filingDateRefusedText(periodStart));
      formRef.current?.querySelector<HTMLInputElement>('input[type="date"]')?.focus();
      return;
    }
    const typed = { filedOn, note: filingNote(note), updatedAt: utcMillis(deviceNow()) };
    const filing: TaxFiling =
      opening.mode === 'new'
        ? {
            id: opening.id,
            periodStart,
            periodEnd,
            taxLabel: null,
            bookId,
            filedFigures: opening.figures,
            createdAt: opening.openedAt,
            ...typed,
          }
        : { ...opening.filing, ...typed };
    const replaced = opening.mode === 'edit' && keepToday ? opening.offered : null;
    session.run(
      async () => {
        const { kind } = await mutateAsync(
          replaced === null
            ? { filing, isNew }
            : { filing, isNew: false, replaceFigures: replaced },
        );
        if (kind !== 'saved') refusal.refuse(kind);
      },
      () => {
        toast(SAVED_TEXT);
      },
      (error) => {
        const refused = refusal.refusedBy(error)?.refused;
        if (refused === 'already-filed') setAlreadyFiled(true);
        else if (refused !== undefined) toast.error(REFUSED_TOASTS[refused]);
        else toastIfNotKept(error, saveFailedText(errorMessage(error)));
      },
    );
  };

  return {
    today,
    filedOn,
    note,
    dateError,
    alreadyFiled,
    dismissAlreadyFiled: () => {
      setAlreadyFiled(false);
    },
    formRef,
    saved: session.saved,
    editor: { status: 'ready' as const, save, ...session.controls },
    changeDate: (date: CivilDate) => {
      setDateError(null);
      setFiledOn(date);
    },
    changeNote: setNote,
    keepToday,
    changeKeepToday: setKeepToday,
  };
}
