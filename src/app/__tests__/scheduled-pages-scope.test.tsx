import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BookId, BookScope } from '@/domain';

import {
  CalendarListPage,
  ScheduledListPage,
  SubscriptionsListPage,
} from '../pages/ScheduledPages';
import { useBookScopeStore } from '../state/book-scope-store';

vi.mock('@/features/scheduled', () => {
  const seen = (name: string) =>
    function Page({ scope }: { scope: BookScope }) {
      return <p data-testid={name}>{JSON.stringify(scope)}</p>;
    };
  return {
    CalendarPage: seen('calendar'),
    ScheduledPage: seen('scheduled'),
    SubscriptionsPage: seen('subscriptions'),
  };
});

const BOOK_SCOPE: BookScope = { kind: 'one', bookId: 'book-7' as BookId };

describe('Scheduled pages follow the Book scope', () => {
  beforeEach(() => {
    useBookScopeStore.setState({ scope: BOOK_SCOPE });
  });

  it.each([
    { testId: 'calendar', Page: CalendarListPage },
    { testId: 'scheduled', Page: ScheduledListPage },
    { testId: 'subscriptions', Page: SubscriptionsListPage },
  ])('hands the shell scope to the $testId page', async ({ testId, Page }) => {
    render(<Page />);
    expect((await screen.findByTestId(testId)).textContent).toBe(JSON.stringify(BOOK_SCOPE));
  });
});
