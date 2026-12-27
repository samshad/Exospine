import type { BookScope } from '@/domain';
import { Link } from 'react-router';
import { LoadError, ManageEmpty, ManageHeader, ManageNoMatch } from '@/components/domain';

import { EDIT_GOALS_TEXT } from './model/goal-text';
import { LoanCard } from './components/LoanCard';
import { LoanFilter } from './components/LoanFilter';
import { LoansTotalsCard } from './components/LoansTotalsCard';
import { NewItemLink } from './components/NewItemLink';
import { useLoansList } from './hooks/use-loans-list';
import {
  LOAD_FAILED_LOANS_TEXT,
  LOAN_BUTTON_TEXT,
  LOANS_MANAGE_PATH,
  LOANS_SUBTITLE,
  LOANS_TEXT,
  NEW_LOAN_PATH,
  NEW_LOAN_TEXT,
  NO_LOANS_MATCH_TEXT,
  noLoansMatchText,
  NO_LOANS_TEXT,
} from './model/loan-text';

/** `/plan/loans`: the totals card, All | Lent | Borrowed, search and a card for each open Loan. */
export function LoansListPage({ scope }: { scope: BookScope }) {
  const page = useLoansList(scope);
  const { shown } = page;
  return (
    <section aria-label={LOANS_TEXT} className="flex flex-col gap-6">
      <ManageHeader
        title={LOANS_TEXT}
        subtitle={LOANS_SUBTITLE}
        newText={LOAN_BUTTON_TEXT}
        newTo={NEW_LOAN_PATH}
      />
      {page.status === 'error' && (
        <LoadError message={LOAD_FAILED_LOANS_TEXT} onRetry={page.retry} />
      )}
      {page.totals !== null && <LoansTotalsCard lines={page.totals} />}
      {page.presence === 'none' && (
        <ManageEmpty title={NO_LOANS_TEXT}>
          <NewItemLink to={NEW_LOAN_PATH} text={NEW_LOAN_TEXT} />
        </ManageEmpty>
      )}
      {page.presence === 'only-archived' && (
        <Link
          to={LOANS_MANAGE_PATH}
          className="self-start text-sm font-medium underline-offset-4 hover:underline"
        >
          {EDIT_GOALS_TEXT}
        </Link>
      )}
      {shown !== null && page.presence === 'some' && (
        <>
          <LoanFilter
            filter={page.filter}
            onFilter={page.onFilter}
            search={page.search}
            onSearch={page.onSearch}
          />
          {shown.length === 0 ? (
            <ManageNoMatch
              message={
                page.search.trim() === ''
                  ? NO_LOANS_MATCH_TEXT
                  : noLoansMatchText(page.search.trim())
              }
              onClear={() => {
                page.onSearch('');
                page.onFilter('all');
              }}
            />
          ) : (
            <ul className="flex flex-col gap-2">
              {shown.map((card) => (
                <LoanCard
                  key={card.id}
                  card={card}
                  books={page.books}
                  needsLook={page.faulty.has(card.id)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
