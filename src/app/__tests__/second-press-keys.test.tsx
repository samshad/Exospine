import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { type Database } from '@/db';
import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import type { CategoryId, LoanId } from '@/domain';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { useReturnFocus } from '@/shared/hooks/use-return-focus';
import { useSecondPressGuard } from '@/shared/hooks/use-second-press-guard';
import { SECOND_PRESS_MS } from '@/shared/lib/second-press';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loanRow } from './helpers/loan-seed';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const lid = 'l1' as LoanId;
const LOAN_SEED = [
  ...ONBOARDED,
  loanStatement(testLoan({ id: lid, countedCategoryId: 'cat-transport' as CategoryId })),
  ...entrySeed([loanRow('p1', lid, 'loan-principal', 100000)]),
];

// jsdom stamps events with the date, a browser with the page's clock.
const stamp = (event: Event) => {
  Object.defineProperty(event, 'timeStamp', { value: performance.now() });
};
beforeEach(() => {
  window.addEventListener('keydown', stamp, true);
});
afterEach(() => {
  window.removeEventListener('keydown', stamp, true);
});

/** A held Enter repeats: a browser presses the button in focus again. user-event lets go first. */
function repeatEnter() {
  const target = document.activeElement ?? document.body;
  const pressed = fireEvent.keyDown(target, { key: 'Enter', repeat: true });
  if (!pressed || !(target instanceof HTMLButtonElement)) return;
  act(() => {
    target.click();
  });
}

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
const dialogGone = () =>
  waitFor(
    () => {
      expect(screen.queryByRole('dialog')).toBeNull();
    },
    { interval: 5 },
  );

/** The Loan page with "Collect payment" filled in and the focus on its Save button. */
async function readyToCollect() {
  let database: Database | null = null;
  const user = userEvent.setup();
  renderApp({
    path: `/plan/loans/${lid}`,
    start: async () => {
      const result = await memoryStart(LOAN_SEED)();
      if (result.kind === 'ready') database = result.database;
      return result;
    },
  });
  const opener = await screen.findByRole('button', { name: 'Record Payment' });
  opener.focus();
  await user.keyboard('{Enter}');
  const dialog = await screen.findByRole('dialog', { name: 'Collect payment' });
  await user.type(await within(dialog).findByLabelText('Amount'), '250');
  within(dialog).getByRole('button', { name: 'Collect' }).focus();
  const payments = async () =>
    (await database?.client.query("SELECT id FROM entries WHERE id <> 'p1'", []))?.length;
  const back = async () => {
    await dialogGone();
    await waitFor(() => {
      expect(opener).toHaveFocus();
    });
  };
  return { user, payments, back };
}

describe('Record Payment by keyboard', () => {
  it('makes one payment while Enter is held, and nothing more until it is let go', async () => {
    const { user, payments, back } = await readyToCollect();
    await user.keyboard('{Enter>}');
    await back();
    repeatEnter();
    await wait(SECOND_PRESS_MS + 50);
    repeatEnter();
    await wait(50);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await payments()).toBe(1);

    await user.keyboard('{/Enter}');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Collect payment' })).toBeInTheDocument();
  });

  it('makes one payment for Enter twice quickly, and opens again for a slow second one', async () => {
    const { user, payments, back } = await readyToCollect();
    await user.keyboard('{Enter}');
    await back();
    await user.keyboard('{Enter}');
    await wait(50);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await payments()).toBe(1);

    await wait(SECOND_PRESS_MS);
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Collect payment' })).toBeInTheDocument();
  });
});

const write = vi.fn(() => Promise.resolve());
const typed = vi.fn();

/** A dialog that gives its focus back through `useReturnFocus`. */
function Host() {
  useSecondPressGuard();
  const [open, setOpen] = useState(false);
  const { remember, onCloseAutoFocus } = useReturnFocus();
  const close = () => {
    setOpen(false);
  };
  const session = useEditorSession(close, false);
  return (
    <>
      <button
        onClick={() => {
          remember();
          setOpen(true);
        }}
      >
        Open
      </button>
      <form onSubmit={typed}>
        <input aria-label="Note" />
      </form>
      {open && (
        <Dialog open onOpenChange={close}>
          <DialogContent aria-describedby={undefined} onCloseAutoFocus={onCloseAutoFocus}>
            <DialogTitle>Pay</DialogTitle>
            <button
              onClick={() => {
                session.run(write, vi.fn());
              }}
            >
              Save
            </button>
            <button onClick={close}>Cancel</button>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

async function openHost(focusOn: string) {
  const user = userEvent.setup();
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <Host /> }])} />);
  const opener = screen.getByRole('button', { name: 'Open' });
  await user.click(opener);
  screen.getByRole('button', { name: focusOn }).focus();
  return {
    user,
    closed: async () => {
      await dialogGone();
      await waitFor(() => {
        expect(opener).toHaveFocus();
      });
    },
  };
}

describe('a dialog that gives its focus back', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['Save', 'Cancel', 'Close'])('stays closed while Enter is held on %s', async (name) => {
    const { user, closed } = await openHost(name);
    await user.keyboard('{Enter>}');
    await closed();
    repeatEnter();
    await wait(20);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(write).toHaveBeenCalledTimes(name === 'Save' ? 1 : 0);
  });

  it('stays closed while Enter is held and Escape closes it', async () => {
    const { user, closed } = await openHost('Save');
    // Held over the title, where it presses nothing.
    screen.getByRole('dialog').focus();
    await user.keyboard('{Enter>}{Escape}');
    await closed();
    repeatEnter();
    await wait(20);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each(['{Enter}', ' '])('takes no new "%s" right after a save', async (key) => {
    const { user, closed } = await openHost('Save');
    await user.keyboard(key);
    await closed();
    await user.keyboard(key);
    await wait(20);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(write).toHaveBeenCalledTimes(1);

    await wait(SECOND_PRESS_MS);
    await user.keyboard(key);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('opens again at once for a new Enter after Cancel', async () => {
    const { user, closed } = await openHost('Cancel');
    await user.keyboard('{Enter}');
    await closed();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('lets Tab and typing through right after a save, and submits no form', async () => {
    const { user, closed } = await openHost('Save');
    await user.keyboard('{Enter}');
    await closed();
    await user.tab();
    const note = screen.getByLabelText('Note');
    expect(note).toHaveFocus();
    await user.keyboard('a b{Enter}');
    expect(note).toHaveValue('a b');
    expect(typed).not.toHaveBeenCalled();
  });
});
