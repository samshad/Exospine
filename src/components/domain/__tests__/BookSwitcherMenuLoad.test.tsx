import { ALL_BOOKS_SCOPE, type Book, type BookId, type BookScope, HOME_BOOK_ID } from '@/domain';
import { act, render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The file with the menu, which the browser fetches at the first use. */
const MENU_FILE = '../BusinessMenu';
const FAILED = 'Could not open the list of Books. Try again.';
/** Long enough for a file that has arrived to show its menu; "the menu opens" below proves it. */
const SHOWN_MS = 100;

const BOOKS = [
  ['Home', HOME_BOOK_ID],
  ['Acme', 'acme'],
  ['Beta', 'beta'],
].map(([name = '', id = ''], sortOrder): Book => ({
  id: id as BookId,
  name,
  kind: id === HOME_BOOK_ID ? 'personal' : 'business',
  colour: null,
  icon: null,
  sortOrder,
  isDefault: id === HOME_BOOK_ID,
  isArchived: false,
}));

/** The connection to the menu's file: it waits until the test lets the file arrive or fail. */
function holdMenuFile() {
  let arrive: () => void = () => undefined;
  let fail: (reason: Error) => void = () => undefined;
  const connection = new Promise<void>((resolve, reject) => {
    arrive = resolve;
    fail = reject;
  });
  vi.doMock(MENU_FILE, async (original) => {
    await connection;
    return original();
  });
  const settle = () =>
    act(async () => {
      await vi.dynamicImportSettled();
      await new Promise((done) => setTimeout(done, SHOWN_MS));
    });
  return {
    arrives: () => {
      arrive();
      return settle();
    },
    fails: () => {
      fail(new TypeError('Failed to fetch dynamically imported module'));
      return settle();
    },
  };
}

/** A page with the switcher and a field beside it, freshly loaded: no menu file yet. */
async function openPage(start: BookScope = ALL_BOOKS_SCOPE) {
  const { BookSwitcher } = await import('../BookSwitcher');
  const { Toaster } = await import('@/components/ui/sonner');
  const onChange = vi.fn<(scope: BookScope) => void>();
  function Page() {
    const [scope, setScope] = useState<BookScope>(start);
    return (
      <>
        <BookSwitcher
          books={BOOKS}
          scope={scope}
          onChange={(next) => {
            onChange(next);
            setScope(next);
          }}
        />
        <input aria-label="Title" />
        <Toaster />
      </>
    );
  }
  render(<Page />);
  return { user: userEvent.setup(), onChange };
}

/** Found again each time: the button may be a new element once the menu is there. */
const part = (name = 'Business') => screen.getByRole('radio', { name });
const choices = () => screen.getAllByRole('menuitemradio');

const PRESSES: [string, (user: UserEvent) => Promise<void>][] = [
  ['a click', (user) => user.click(part())],
  ['Enter', (user) => pressKey(user, '{Enter}')],
  ['Space', (user) => pressKey(user, ' ')],
];

async function pressKey(user: UserEvent, key: string) {
  act(() => {
    part().focus();
  });
  await user.keyboard(key);
}

beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  vi.doUnmock(MENU_FILE);
});

describe('the first opening of the Business menu', () => {
  it.each(PRESSES)('opens once its file is there, after %s', async (_name, press) => {
    const file = holdMenuFile();
    const { user, onChange } = await openPage();
    expect(part()).toHaveAttribute('aria-haspopup', 'menu');
    expect(part()).toHaveAttribute('aria-expanded', 'false');
    await press(user);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await file.arrives();
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    // An open menu hides the page behind it from assistive technology.
    expect(screen.getByRole('radio', { name: 'Business', hidden: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(choices().map((item) => item.textContent)).toEqual([
      'All business Books',
      'Acme',
      'Beta',
    ]);
    expect(onChange).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(part()).toHaveFocus();
    expect(part()).toHaveAttribute('aria-haspopup', 'menu');
    expect(part()).toHaveAttribute('aria-expanded', 'false');
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(PRESSES.slice(1))('puts the focus on the first choice after %s', async (_name, press) => {
    const file = holdMenuFile();
    const { user } = await openPage();
    await press(user);
    await file.arrives();
    expect(choices()[0]).toHaveFocus();
  });

  it.each(PRESSES)('opens and stays open when pressed twice by %s', async (_name, press) => {
    const file = holdMenuFile();
    const { user, onChange } = await openPage();
    await press(user);
    await press(user);
    await file.arrives();
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('views the chosen Book, names the part after it and gives it the focus', async () => {
    const file = holdMenuFile();
    const { user, onChange } = await openPage();
    await user.click(part());
    await file.arrives();
    await user.click(screen.getByRole('menuitemradio', { name: 'Beta' }));
    expect(onChange.mock.calls).toEqual([[{ kind: 'one', bookId: 'beta' }]]);
    expect(part('Beta')).toBeChecked();
    expect(part('Beta')).toHaveFocus();
  });

  it('is named after the viewed Book before its file is there, and after', async () => {
    const file = holdMenuFile();
    const { user } = await openPage({ kind: 'one', bookId: 'beta' as BookId });
    const expectClosedBeta = () => {
      expect(part('Beta')).toBeChecked();
      expect(part('Beta')).toHaveAttribute('aria-haspopup', 'menu');
      expect(part('Beta')).toHaveAttribute('aria-expanded', 'false');
    };
    expectClosedBeta();
    await user.click(part('Beta'));
    await file.arrives();
    expect(screen.getByRole('menuitemradio', { name: 'Beta' })).toBeChecked();
    await user.keyboard('{Escape}');
    expectClosedBeta();
  });

  it('does not open when the focus has moved on, and opens at the next press', async () => {
    const file = holdMenuFile();
    const { user, onChange } = await openPage();
    await user.click(part());
    const field = screen.getByRole('textbox', { name: 'Title' });
    await user.type(field, 'Rent');
    await file.arrives();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(field).toHaveValue('Rent');
    expect(onChange).not.toHaveBeenCalled();
    await user.click(part());
    expect(await screen.findByRole('menu')).toBeInTheDocument();
  });
});

describe('a Business menu that cannot load', () => {
  it.each(PRESSES)('says so, changes nothing and tries again at %s', async (_name, press) => {
    const lost = holdMenuFile();
    const { user, onChange } = await openPage();
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Rent');
    await press(user);
    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
    await lost.fails();
    expect(screen.getByText(FAILED)).toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(part()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('radio', { name: 'All Books' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Rent');
    expect(onChange).not.toHaveBeenCalled();

    const back = holdMenuFile();
    await press(user);
    await back.arrives();
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
