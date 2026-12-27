import { type BookId, HOME_BOOK_ID } from '@/domain';
import type { Statement } from '@/db';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { BookSwitcher } from '@/components/domain/BookSwitcher';
import { ONBOARDED, renderApp } from './helpers/render-app';

const BUSINESS = (id: string, name: string, archived = 0): Statement => ({
  sql: `INSERT INTO books (id, name, kind, is_archived, created_at, updated_at)
        VALUES (?, ?, 'business', ?, 0, 0)`,
  params: [id, name, archived],
});

function setWide(wide: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  setWide(true);
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe('AppShell layout', () => {
  it('wide: one top bar with the visible Workspaces and no bottom tab bar', async () => {
    renderApp({ path: '/', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getAllByRole('navigation', { name: 'Workspaces' })).toHaveLength(1);
    const bar = screen.getByRole('banner');
    expect(within(bar).getByRole('navigation', { name: 'Workspaces' })).toBeInTheDocument();
    expect(bar.firstElementChild).toHaveClass('max-w-[1472px]', 'mx-auto');
  });

  it('narrow: compact top bar and a bottom tab bar with 44 px targets and safe-area inset', async () => {
    setWide(false);
    renderApp({ path: '/', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    const bar = screen.getByRole('banner');
    expect(within(bar).queryByRole('navigation')).not.toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Workspaces' });
    expect(tabs.className).toContain('safe-area-inset-bottom');
    expect(within(tabs).getByRole('list')).toHaveClass('flex-wrap');
    for (const link of within(tabs).getAllByRole('link')) {
      expect(link).toHaveClass('min-h-[44px]', 'min-w-[44px]');
    }
  });

  it('opens Overview at /, and each Workspace has its own address', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    await user.click(screen.getByRole('link', { name: 'Accounts' }));
    expect(await screen.findByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Accounts' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
  });

  it('goes Back and Forward between Workspaces', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/overview', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    await user.click(screen.getByRole('link', { name: 'Entries' }));
    await screen.findByRole('heading', { name: 'Entries' });
    await act(() => router.navigate(-1));
    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    await act(() => router.navigate(1));
    expect(await screen.findByRole('heading', { name: 'Entries' })).toBeInTheDocument();
  });

  it.each(['overview', 'entries', 'accounts'])(
    'opens /%s directly and marks it current',
    async (name) => {
      renderApp({ path: `/${name}`, seed: ONBOARDED });
      const link = await screen.findByRole('link', { name: new RegExp(`^${name}$`, 'i') });
      expect(link).toHaveAttribute('aria-current', 'page');
    },
  );

  it('shows a not-found page with a link back to Overview', async () => {
    renderApp({ path: '/nowhere', seed: ONBOARDED });
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Overview' })).toHaveAttribute(
      'href',
      '/overview',
    );
  });
});

describe('Plan and Reports', () => {
  it('opens the Plan page at /plan and lists Plan after Accounts', async () => {
    for (const wide of [true, false]) {
      setWide(wide);
      const { router, unmount } = renderApp({ path: '/plan', seed: ONBOARDED });
      expect(await screen.findByRole('heading', { name: 'Plan' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/plan');
      const nav = screen.getByRole('navigation', { name: 'Workspaces' });
      expect(
        within(nav)
          .getAllByRole('link')
          .map((link) => link.textContent),
      ).toEqual(['Overview', 'Entries', 'Accounts', 'Plan', 'Reports']);
      expect(within(nav).getByRole('link', { name: 'Plan' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      unmount();
    }
  });

  it('opens Reports at /reports with a Reports link after Plan', async () => {
    const { router } = renderApp({ path: '/reports', seed: ONBOARDED });
    expect(await screen.findByRole('heading', { name: 'Reports' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/reports/monthly-ledger');
    const nav = screen.getByRole('navigation', { name: 'Workspaces' });
    expect(within(nav).getByRole('link', { name: 'Reports' })).toBeInTheDocument();
  });
});

describe('Book switcher', () => {
  it('renders no Book control with only Home', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    expect(screen.queryByRole('radiogroup', { name: 'Book' })).not.toBeInTheDocument();
  });

  it('shows All Books, Home and the Book name when there is exactly one business Book', async () => {
    renderApp({ path: '/overview', seed: [...ONBOARDED, BUSINESS('b1', 'Acme Studio')] });
    const group = await screen.findByRole('radiogroup', { name: 'Book' });
    const labels = within(group)
      .getAllByRole('radio')
      .map((radio) => radio.textContent);
    expect(labels).toEqual(['All Books', 'Home', 'Acme Studio']);
  });

  it('says Business when there are several business Books', async () => {
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, BUSINESS('b1', 'Acme'), BUSINESS('b2', 'Beta')],
    });
    const radio = await screen.findByRole('radio', { name: 'Business' });
    expect(radio).toHaveAttribute('aria-haspopup', 'menu');
  });

  it('shows the menu for one active Book plus an archived one', async () => {
    const user = userEvent.setup();
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, BUSINESS('b1', 'Acme'), BUSINESS('b2', 'Old', 1)],
    });
    await user.click(await screen.findByRole('radio', { name: 'Business' }));
    const items = await screen.findAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent)).toEqual(['All business Books', 'Acme']);
  });

  it('lists All business Books and each Book; picking one sets scope and label', async () => {
    const user = userEvent.setup();
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, BUSINESS('b1', 'Acme'), BUSINESS('b2', 'Beta')],
    });
    await user.click(await screen.findByRole('radio', { name: 'Business' }));
    const items = await screen.findAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent)).toEqual(['All business Books', 'Acme', 'Beta']);
    await user.click(screen.getByRole('menuitemradio', { name: 'Beta' }));
    expect(useBookScopeStore.getState().scope).toEqual({ kind: 'one', bookId: 'b2' });
    expect(await screen.findByRole('radio', { name: 'Beta' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveFocus();
    await user.click(screen.getByRole('radio', { name: 'Beta' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'All business Books' }));
    expect(useBookScopeStore.getState().scope).toEqual({
      kind: 'all-except',
      bookId: HOME_BOOK_ID,
    });
    expect(await screen.findByRole('radio', { name: 'Business' })).toBeChecked();
  });

  it('arrow keys landing on the menu segment pick All business Books', async () => {
    const user = userEvent.setup();
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, BUSINESS('b1', 'Acme'), BUSINESS('b2', 'Beta')],
    });
    await user.click(await screen.findByRole('radio', { name: 'Home' }));
    await user.keyboard('{ArrowRight}');
    expect(useBookScopeStore.getState().scope).toEqual({
      kind: 'all-except',
      bookId: HOME_BOOK_ID,
    });
    expect(screen.getByRole('radio', { name: 'Business' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findAllByRole('menuitemradio')).toHaveLength(3);
  });

  it('returns to All Books when the viewed Book is not offered', async () => {
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'b2' as BookId } });
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, BUSINESS('b1', 'Acme'), BUSINESS('b2', 'Beta', 1)],
    });
    await waitFor(() => {
      expect(useBookScopeStore.getState().scope).toEqual({ kind: 'all' });
    });
  });

  it('changes the viewed Book in shared state, by click and by arrow keys', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/overview', seed: [...ONBOARDED, BUSINESS('b1', 'Acme')] });
    await user.click(await screen.findByRole('radio', { name: 'Home' }));
    expect(useBookScopeStore.getState().scope).toEqual({ kind: 'one', bookId: HOME_BOOK_ID });
    expect(screen.getByRole('radio', { name: 'Home' })).toBeChecked();
    await user.keyboard('{ArrowRight}');
    expect(useBookScopeStore.getState().scope).toEqual({
      kind: 'all-except',
      bookId: HOME_BOOK_ID,
    });
    expect(screen.getByRole('radio', { name: 'Acme' })).toHaveFocus();
  });

  it('is on its own full-width row in the narrow layout', async () => {
    setWide(false);
    renderApp({ path: '/overview', seed: [...ONBOARDED, BUSINESS('b1', 'Acme')] });
    const group = await screen.findByRole('radiogroup', { name: 'Book' });
    expect(group).toHaveClass('w-full');
    expect(within(screen.getByRole('banner')).getByRole('radiogroup')).toBe(group);
    expect(group.parentElement?.childElementCount).toBe(1);
  });

  it('renders nothing when the only business Book is archived', async () => {
    renderApp({ path: '/overview', seed: [...ONBOARDED, BUSINESS('b1', 'Acme', 1)] });
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    expect(screen.queryByRole('radiogroup', { name: 'Book' })).not.toBeInTheDocument();
  });

  it('falls back to All Books when no active business Book remains', async () => {
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    renderApp({ path: '/overview', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    await waitFor(() => {
      expect(useBookScopeStore.getState().scope).toEqual({ kind: 'all' });
    });
  });

  it('does not write the viewed Book to the database', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/overview', seed: [...ONBOARDED, BUSINESS('b1', 'Acme')] });
    await user.click(await screen.findByRole('radio', { name: 'Home' }));
    // Scope lives in the Zustand store only: no device preference key exists for it.
    expect(Object.keys(useBookScopeStore.getState())).toEqual(['scope', 'setScope']);
  });
});

describe('BookSwitcher archiving', () => {
  const book = (isArchived: boolean) => ({
    id: 'b1' as BookId,
    name: 'Acme',
    kind: 'business' as const,
    colour: null,
    icon: null,
    sortOrder: 0,
    isDefault: false,
    isArchived,
  });

  it('disappears when the last active business Book is archived', () => {
    const props = { scope: { kind: 'all' } as const, onChange: () => undefined };
    const { rerender } = render(<BookSwitcher books={[book(false)]} {...props} />);
    expect(screen.getByRole('radiogroup', { name: 'Book' })).toBeInTheDocument();
    rerender(<BookSwitcher books={[book(true)]} {...props} />);
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });
});
