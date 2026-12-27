import { testEntry } from '@/db/testing';
import type { CivilDate, EntryId, EntryKind } from '@/domain';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ResolvableRow } from '../components/ResolvableRow';
import type { WaitingItem } from '../model/scheduled-page';

const itemOf = (id: string, title: string, kind: EntryKind): WaitingItem => {
  const entry = testEntry({
    id: id as EntryId,
    title,
    kind,
    status: 'scheduled',
    dueOn: '2026-12-20' as CivilDate,
  });
  return {
    entry,
    halves: [entry],
    accountName: 'Cash',
    categoryName: null,
    pair: null,
    dueText: 'due Dec 20, 2026',
    marker: null,
    readOnly: true,
  };
};

describe('Scheduled row loan tag (story 112)', () => {
  it('tags a Loan or Forgiven row and leaves other rows plain', () => {
    // The waiting Installment (Loan payment) tag is covered in LoanRowTags.test.tsx; the row frame
    // is rendered directly here for the kinds the Scheduled page does not list.
    const rows: readonly [string, EntryKind, string | null][] = [
      ['Car principal', 'loan-principal', 'Loan'],
      ['Car forgiven', 'loan-forgiveness', 'Forgiven'],
      ['Plain row', 'standard', null],
    ];
    render(
      <MemoryRouter>
        {rows.map(([title, kind], index) => (
          <ResolvableRow
            key={title}
            item={itemOf(`e${String(index)}`, title, kind)}
            books={[]}
            facts={null}
            actions={null}
          />
        ))}
      </MemoryRouter>,
    );
    for (const [title, , tag] of rows) {
      const row = screen.getByRole('button', { name: new RegExp(title) });
      for (const text of ['Loan', 'Loan payment', 'Forgiven']) {
        const present = within(row).queryByText(text) !== null;
        expect(present).toBe(text === tag);
      }
    }
  });
});
