import {
  EMPTY_FILTER,
  NO_CATEGORY_HELP,
  type Account,
  type AccountId,
  type Category,
  type CategoryId,
  type CurrencyCode,
} from '@/domain';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AccountsSection } from '../entry-filter/AccountsSection';
import { CategoriesSection } from '../entry-filter/CategoriesSection';
import { ChoiceList } from '../entry-filter/ChoiceList';

function follows(a: HTMLElement, b: HTMLElement) {
  return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

describe('ChoiceList groups and greyed rows', () => {
  it('shows a sub-heading before the first option of each group, in order', () => {
    render(
      <ChoiceList<string>
        legend="Things"
        options={[
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Bravo', group: 'Later' },
          { value: 'c', label: 'Charlie', group: 'Later' },
          { value: 'd', label: 'Delta', group: 'Last' },
        ]}
        selected={[]}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Later', 'Last']);
    const later = screen.getByRole('heading', { name: 'Later' });
    expect(follows(screen.getByRole('checkbox', { name: 'Alpha' }), later)).toBe(true);
    expect(follows(later, screen.getByRole('checkbox', { name: 'Bravo' }))).toBe(true);
    expect(
      follows(
        screen.getByRole('checkbox', { name: 'Charlie' }),
        screen.getByRole('heading', { name: 'Last' }),
      ),
    ).toBe(true);
  });

  it('shows no heading when no option has a group', () => {
    render(
      <ChoiceList<string>
        legend="Things"
        options={[{ value: 'a', label: 'Alpha' }]}
        selected={[]}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('greys a row with its note, keeps it focusable, and does nothing on an unticked tap', async () => {
    const onToggle = vi.fn();
    const user = userEvent.setup();
    render(
      <ChoiceList<string>
        legend="Things"
        options={[{ value: 'a', label: 'Alpha', disabled: true, note: 'Not for you' }]}
        selected={[]}
        onToggle={onToggle}
      />,
    );
    const box = screen.getByRole('checkbox', { name: 'Alpha' });
    expect(box).toHaveAttribute('aria-disabled', 'true');
    expect(box).not.toBeDisabled();
    expect(box).toHaveAccessibleDescription('Not for you');
    await user.click(box);
    expect(onToggle).not.toHaveBeenCalled();
    box.focus();
    expect(box).toHaveFocus();
  });

  it('unticks a ticked greyed row (D21)', async () => {
    const onToggle = vi.fn();
    const user = userEvent.setup();
    render(
      <ChoiceList<string>
        legend="Things"
        options={[{ value: 'a', label: 'Alpha', disabled: true, note: 'Not for you' }]}
        selected={['a']}
        onToggle={onToggle}
      />,
    );
    await user.click(screen.getByRole('checkbox', { name: 'Alpha' }));
    expect(onToggle).toHaveBeenCalledWith('a');
  });
});

describe('ChoiceList long labels', () => {
  it('lets an unbroken 100-character label wrap instead of widening the row', () => {
    const long = 'B'.repeat(100);
    render(
      <ChoiceList<string>
        legend="Things"
        options={[{ value: 'a', label: long }]}
        selected={[]}
        onToggle={vi.fn()}
      />,
    );
    const label = screen.getByRole('checkbox', { name: long }).closest('label');
    const text = screen.getByText(long);
    expect(text).toHaveClass('min-w-0', '[overflow-wrap:anywhere]');
    expect(label).toHaveClass('min-w-0');
  });
});

const account = (id: string, name: string, isClosed: boolean): Account => ({
  id: id as AccountId,
  name,
  type: 'checking',
  last4: null,
  currency: 'CAD' as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed,
});

describe('AccountsSection closedGroup', () => {
  const accounts = [account('x', 'Old', true), account('a', 'Open', false)];
  it('lists open Accounts first and closed ones under "Closed accounts"', () => {
    render(
      <AccountsSection
        draft={{ accountIds: [] }}
        onDraft={vi.fn()}
        accounts={accounts}
        closedGroup
      />,
    );
    const heading = screen.getByRole('heading', { name: 'Closed accounts' });
    expect(follows(screen.getByRole('checkbox', { name: 'Open' }), heading)).toBe(true);
    expect(follows(heading, screen.getByRole('checkbox', { name: 'Old' }))).toBe(true);
  });
  it('keeps the plain list without it', () => {
    render(<AccountsSection draft={{ accountIds: [] }} onDraft={vi.fn()} accounts={accounts} />);
    expect(screen.queryByRole('heading', { name: 'Closed accounts' })).toBeNull();
    expect(screen.getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual([
      'Old',
      'Open',
    ]);
  });
});

const cat = (id: string, name: string, parentId: string | null, isArchived: boolean): Category => ({
  id: id as CategoryId,
  name,
  kind: 'expense',
  parentId: parentId as CategoryId | null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived,
});

describe('CategoriesSection archivedGroup', () => {
  const categories = [
    cat('food', 'Food', null, false),
    cat('old', 'Old main', null, true),
    cat('groc', 'Groceries', 'food', false),
    cat('oldsub', 'Old sub', 'food', true),
  ];
  const fields = { ...EMPTY_FILTER, categoryIds: [] as CategoryId[] };
  it('lists archived mains under "Archived", and keeps Not these categories', () => {
    render(
      <CategoriesSection
        draft={fields}
        onDraft={vi.fn()}
        categories={categories}
        help={NO_CATEGORY_HELP}
        archivedGroup
      />,
    );
    expect(screen.getByRole('heading', { name: 'Archived' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Old main' })).toBeVisible();
    expect(screen.getByRole('switch', { name: 'Not these categories' })).toBeVisible();
  });
  it('lists archived Subcategories under "Archived" and keeps No subcategory', () => {
    render(
      <CategoriesSection
        draft={{ ...fields, categoryIds: ['food' as CategoryId] }}
        onDraft={vi.fn()}
        categories={categories}
        help={NO_CATEGORY_HELP}
        archivedGroup
      />,
    );
    const subs = screen.getByRole('group', { name: 'Subcategories' });
    expect(within(subs).getByRole('heading', { name: 'Archived' })).toBeVisible();
    expect(within(subs).getByRole('checkbox', { name: 'Old sub' })).toBeVisible();
    expect(screen.getByRole('switch', { name: 'No subcategory' })).toBeVisible();
  });
  it('hides archived ones as before without it', () => {
    render(
      <CategoriesSection
        draft={fields}
        onDraft={vi.fn()}
        categories={categories}
        help={NO_CATEGORY_HELP}
      />,
    );
    expect(screen.queryByRole('checkbox', { name: 'Old main' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Archived' })).toBeNull();
  });
});
