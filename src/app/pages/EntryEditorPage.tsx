import {
  parseBookId,
  parseBudgetId,
  parseCategoryId,
  parseCivilDate,
  parseGoalId,
  type Result,
} from '@/domain';
import { EntryEditor } from '@/features/entries';
import { forgetEntryAmount, heldEntryAmount } from '@/shared/lib/entry-amount';
import { backgroundKeyOf, backgroundOf } from '@/shared/lib/modal-route';
import {
  requestedAccountParam,
  requestedBookParam,
  requestedBudgetParam,
  requestedCategoryParam,
  requestedDate,
  requestedGoalParam,
  requestedSchedule,
  requestedSideParam,
  requestedTransfer,
  requestedTransferFrom,
  requestedTransferTo,
} from '@/shared/lib/new-entry-address';
import { Suspense } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';

import { useBookScopeStore } from '../state/book-scope-store';
import { BackgroundPage } from '../router/background-page';

/** A parameter of the address as its own type; undefined when it is absent or not valid. */
function validParam<T>(
  text: string | null,
  parse: (text: string) => Result<T, string>,
): T | undefined {
  const parsed = parse(text ?? '');
  return parsed.ok ? parsed.value : undefined;
}

/** An editor dialog over the page the user was on. */
export function EntryEditorPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { entryId } = useParams();
  const viewedBook = useBookScopeStore((state) => state.scope);
  const accountParam = requestedAccountParam(location.search);
  const transferFrom = requestedTransferFrom(location.search);
  const background = backgroundOf(location.state);
  const start = {
    schedule: requestedSchedule(location.search) ?? undefined,
    date: validParam(requestedDate(location.search), parseCivilDate),
    budget: validParam(requestedBudgetParam(location.search), parseBudgetId),
    book: validParam(requestedBookParam(location.search), parseBookId),
    side: requestedSideParam(location.search) ?? undefined,
    goal: validParam(requestedGoalParam(location.search), parseGoalId),
    amountMinor: heldEntryAmount(location.state),
    categoryId: validParam(requestedCategoryParam(location.search), parseCategoryId),
  };
  const close = () =>
    void (background === null ? navigate('/entries', { replace: true }) : navigate(-1));
  return (
    <>
      <BackgroundPage
        path={background ?? '/entries'}
        backgroundKey={backgroundKeyOf(location.state)}
      />
      <Suspense fallback={null}>
        <EntryEditor
          // One editor per Entry, and per address of a new one: nothing of one shows on the next.
          key={entryId ?? `new${location.search}`}
          onClose={close}
          onAddedAnother={() => {
            forgetEntryAmount(location.state);
          }}
          viewedBook={viewedBook}
          entryId={entryId}
          accountParam={accountParam ?? undefined}
          mode={requestedTransfer(location.search) ? 'transfer' : undefined}
          from={transferFrom ?? undefined}
          to={requestedTransferTo(location.search) ?? undefined}
          start={start}
        />
      </Suspense>
    </>
  );
}
