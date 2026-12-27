import { newEntryId, useCopyEntry } from '@/db';
import {
  type Account,
  type AccountId,
  type Book,
  type CivilDate,
  copyBookName,
  copyToAccount,
  duplicateEntry,
  type Entry,
  utcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { isRetryingSave, toastIfNotKept } from '@/shared/lib/retrying-save';
import { guardEveryPress } from '@/shared/lib/second-press';
import { useState } from 'react';
import { toast } from 'sonner';

import { heldCopies, useCloseWhenCopied, useHeldCopy } from './held-copies';
import { copiedText } from '../model/entry-messages';
import type { SavingSession } from './use-saving-session';

interface EntryActionsInput {
  /** The Entry as saved, for Duplicate and Copy; null for a new Entry or one already duplicated. */
  source: Entry | null;
  accounts: readonly Account[];
  books: readonly Book[];
  viewedBook: Book | undefined;
  today: CivilDate;
  /** The editor's session: every write it starts holds its one in-flight guard until it settles. */
  session: SavingSession;
  submit: (addAnother: boolean) => void;
  /** Resets the editor to this prefilled new Entry; nothing is written until Save. */
  onDuplicate: (copy: Entry) => void;
}

const COPY_FAILED = 'Could not copy this entry.';

interface CopyInput {
  source: Entry;
  target: Account;
  books: readonly Book[];
  viewedBook: Book | undefined;
  session: SavingSession;
  copyEntry: ReturnType<typeof useCopyEntry>;
}

/**
 * Writes the copy through the editor session, which stays open; the toast hangs off `mutateAsync().then`.
 * One press, one copy (#125): Copy stays held for this source Entry until the queued copy settles.
 */
function copyOnto({ source, target, books, viewedBook, session, copyEntry }: CopyInput) {
  if (session.locked() || heldCopies.holdsAny([source.id])) return;
  const copy = copyToAccount(source, target, {
    newId: newEntryId(),
    books,
    viewedBook,
    now: utcMillis(deviceNow()),
  });
  if (!copy.ok) {
    toast(COPY_FAILED);
    return;
  }
  session.run(
    () => heldCopies.hold([source.id], copyEntry.mutateAsync(copy.value)),
    () => {
      toast(copiedText(target));
    },
    (error) => {
      // Like Save: the Save Tracker keeps the copy and retries, and the save banner reports
      // it. A "could not copy" here would be false and invite a second copy.
      if (!isRetryingSave(error)) {
        // Never reached the Save Tracker, so nothing is retried; quiet after "Go back".
        toastIfNotKept(error, COPY_FAILED);
        return;
      }
      void error.settled.then((saved) => {
        if (saved) toast(copiedText(target));
      });
    },
    { close: 'stay-open' },
  );
}

/** The editor's footer actions beyond Save: Duplicate, Copy to account and Save & add another. */
export function useEntryActions(input: EntryActionsInput) {
  const { source, accounts, books, viewedBook, today, session, submit, onDuplicate } = input;
  const copyEntry = useCopyEntry();
  const copyWaiting = useHeldCopy(source === null ? [] : [source.id]);
  const [copyOpen, setCopyOpen] = useState(false);
  useCloseWhenCopied(copyOpen && source !== null ? [source.id] : [], () => {
    setCopyOpen(false);
    guardEveryPress();
  });

  const duplicate = () => {
    if (source === null || session.locked()) return;
    const copy = duplicateEntry(source, {
      newId: newEntryId(),
      today,
      now: utcMillis(deviceNow()),
      accounts,
      books,
      viewedBook,
    });
    if (copy.ok) onDuplicate(copy.value);
  };

  const copyTo = (accountId: AccountId) => {
    setCopyOpen(false);
    const target = accounts.find((account) => account.id === accountId);
    if (source === null || target === undefined) return;
    copyOnto({ source, target, books, viewedBook, session, copyEntry });
  };

  return {
    duplicate,
    copyTo,
    copyOpen,
    setCopyOpen,
    copyWaiting,
    copyBookNameOf: (accountId: AccountId) => {
      const target = accounts.find((account) => account.id === accountId);
      return target === undefined ? null : copyBookName(target, { books, viewedBook });
    },
    saveAndAddAnother: () => {
      submit(true);
    },
  };
}
