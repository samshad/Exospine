import { Link } from 'react-router';

import type { LoansSectionPage } from '../model/loan-card';
import {
  LOAD_FAILED_LOANS_TEXT,
  LOANS_MANAGE_PATH,
  LOANS_SUBTITLE,
  LOANS_PATH,
  LOANS_TEXT,
  NEW_LOAN_PATH,
  NEW_LOAN_TEXT,
  NO_LOANS_TEXT,
  SEE_ALL_LOANS_TEXT,
} from '../model/loan-text';
import { EDIT_GOALS_TEXT } from '../model/goal-text';
import { ItemsSection, type ItemsSectionTexts } from './ItemsSection';
import { LoanCard } from './LoanCard';

const LOAN_SECTION_TEXTS: ItemsSectionTexts = {
  title: LOANS_TEXT,
  subtitle: LOANS_SUBTITLE,
  editTo: LOANS_MANAGE_PATH,
  editText: EDIT_GOALS_TEXT,
  loadFailed: LOAD_FAILED_LOANS_TEXT,
  empty: NO_LOANS_TEXT,
  newText: NEW_LOAN_TEXT,
  newTo: NEW_LOAN_PATH,
};

/** The Plan Loans section: the pinned open Loans as cards, then "See all loans". */
export function LoansSection({ page }: { page: LoansSectionPage }) {
  return (
    <div className="flex flex-col gap-4">
      <ItemsSection
        page={page}
        items={page.cards}
        texts={LOAN_SECTION_TEXTS}
        emptyHidden={page.hasLoans}
        renderItem={(card) => (
          <LoanCard
            key={card.id}
            card={card}
            books={page.books}
            needsLook={page.faulty.has(card.id)}
          />
        )}
      />
      <Link
        to={LOANS_PATH}
        className="self-start text-sm font-medium underline-offset-4 hover:underline"
      >
        {SEE_ALL_LOANS_TEXT}
      </Link>
    </div>
  );
}
