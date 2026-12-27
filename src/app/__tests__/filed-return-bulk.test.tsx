import { DeleteDialog } from '@/components/domain/DeleteDialog';
import type { FiledQuestionPort, StartupResult } from '@/db';
import { entrySeed } from '@/db/testing';
import type { BookId, CivilDate } from '@/domain';
import { useFiledQuestion } from '@/db/hooks/filed-question-port';
import type { FiledQuestion } from '@/domain';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { createMemoryRouter, MemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FiledQuestionHost } from '../providers/FiledQuestionHost';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { BUSINESS_SEED, purchase, sale } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

const QUESTION: FiledQuestion = {
  title: 'Change a filed return?',
  text: 'This entry is dated inside Q3 2026, which you already filed. Deleting it changes that return.',
  confirm: 'Delete anyway',
  cancel: 'Go back',
};

const questionDialog = () => screen.findByRole('dialog', { name: QUESTION.title });

/** Holds back the queue's file, so a test can act while it loads; `onLoad` runs when it is asked for. */
function holdQueueFile(onLoad?: () => void) {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  vi.doMock('../providers/FiledQuestionQueue', async (importOriginal) => {
    onLoad?.();
    await gate;
    return importOriginal();
  });
  return async () => {
    await act(async () => {
      open();
      await import('../providers/FiledQuestionQueue');
    });
    vi.doUnmock('../providers/FiledQuestionQueue');
  };
}

/** Makes the queue's file fail to load, until the returned call. */
function breakQueueFile() {
  vi.doMock('../providers/FiledQuestionQueue', () => {
    throw new Error('offline');
  });
  return () => {
    vi.doUnmock('../providers/FiledQuestionQueue');
  };
}

describe('the filed-return question over another dialog', () => {
  function Asker({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
    const ask = useFiledQuestion();
    return (
      <button
        type="button"
        onClick={() => void ask(QUESTION, document.activeElement).then(onAnswer)}
      >
        Write
      </button>
    );
  }

  async function open() {
    const onAnswer = vi.fn();
    const onCloseBelow = vi.fn();
    render(
      <MemoryRouter>
        <FiledQuestionHost>
          <Dialog
            open
            onOpenChange={(next) => {
              if (!next) onCloseBelow();
            }}
          >
            <DialogContent>
              <DialogTitle>Below</DialogTitle>
              <DialogDescription>The dialog below.</DialogDescription>
              <Asker onAnswer={onAnswer} />
            </DialogContent>
          </Dialog>
        </FiledQuestionHost>
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    const write = screen.getByRole('button', { name: 'Write' });
    await user.click(write);
    const question = await questionDialog();
    return { user, write, question, onAnswer, onCloseBelow };
  }

  it('looks like the other questions: "Go back" highlighted and focused', async () => {
    const { question } = await open();
    const back = within(question).getByRole('button', { name: 'Go back' });
    expect(back).toHaveAttribute('data-variant', 'default');
    await waitFor(() => {
      expect(back).toHaveFocus();
    });
    expect(within(question).getByRole('button', { name: 'Delete anyway' })).toHaveAttribute(
      'data-variant',
      'outline',
    );
  });

  // jsdom does not run the CSS that holds the press back, so the class is what can be seen.
  it('guards both answers against a second press', async () => {
    const { question } = await open();
    const footer = question.querySelector('.press-guard');
    for (const name of ['Go back', 'Delete anyway']) {
      expect(footer).toContainElement(within(question).getByRole('button', { name }));
    }
  });

  it('holds no press back in a dialog that does not ask for it', () => {
    render(
      <DeleteDialog open title="Delete it?" message="It goes." onClose={vi.fn()} actions={[]} />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete it?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(dialog.querySelector('.press-guard')).toBeNull();
  });

  it('keeps the dialog below open on a click in the question', async () => {
    const { user, question, onAnswer, onCloseBelow } = await open();
    await user.click(within(question).getByText(QUESTION.text));
    expect(onCloseBelow).not.toHaveBeenCalled();
    await user.click(within(question).getByRole('button', { name: 'Delete anyway' }));
    await waitFor(() => {
      expect(onAnswer).toHaveBeenCalledWith(true);
    });
    expect(onCloseBelow).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Below' })).toBeInTheDocument();
  });

  // A double-click on the button that asks lands its second click here (ruling T16).
  it('stays open, unanswered, on a press outside the question', async () => {
    const { user, question, onAnswer, onCloseBelow } = await open();
    const overlay = [...document.querySelectorAll('[data-slot="dialog-overlay"]')].at(-1);
    if (overlay === undefined) throw new Error('no overlay');
    await user.click(overlay);
    expect(question).toBeInTheDocument();
    expect(onAnswer).not.toHaveBeenCalled();
    expect(onCloseBelow).not.toHaveBeenCalled();
    // The dialog below is hidden from the role tree while the question is over it.
    expect(screen.getByText('The dialog below.')).toBeInTheDocument();
  });

  it('gives the focus back to a disabled opener also from the dialog below', async () => {
    const { user, write, onAnswer } = await open();
    act(() => {
      write.setAttribute('disabled', '');
    });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(onAnswer).toHaveBeenCalledWith(false);
    });
    // The dialog holds the opener, so its focus is no move away.
    await act(async () => {
      screen.getByRole('dialog', { name: 'Below' }).focus();
      write.removeAttribute('disabled');
      await Promise.resolve();
    });
    expect(write).toHaveFocus();
  });

  it('closes only the question on Escape, and focus returns', async () => {
    const { user, write, onAnswer, onCloseBelow } = await open();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(onAnswer).toHaveBeenCalledWith(false);
    });
    expect(screen.queryByRole('dialog', { name: QUESTION.title })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Below' })).toBeInTheDocument();
    expect(onCloseBelow).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(write).toHaveFocus();
    });
  });
});

describe('the life of the filed-return question (rule 15)', () => {
  const SECOND: FiledQuestion = { ...QUESTION, title: 'Second', confirm: 'Save anyway' };

  function open(strict = false) {
    let port: FiledQuestionPort | undefined;
    function Grab() {
      port = useFiledQuestion();
      return null;
    }
    const router = createMemoryRouter(
      [
        {
          path: '*',
          element: (
            <FiledQuestionHost>
              <Grab />
              <button type="button">Opener</button>
              <button type="button">Elsewhere</button>
            </FiledQuestionHost>
          ),
        },
      ],
      { initialEntries: ['/entries'] },
    );
    const tree = <RouterProvider router={router} />;
    const { unmount } = render(strict ? <StrictMode>{tree}</StrictMode> : tree);
    const answers: string[] = [];
    const ask = (name: string, question = QUESTION) => {
      void port?.(question, document.activeElement).then(
        (yes) => answers.push(`${name}:${String(yes)}`),
        () => answers.push(`${name}:failed`),
      );
    };
    const user = userEvent.setup();
    const go = (to: string) => act(() => router.navigate(to));
    return { unmount, user, ask, answers, go };
  }

  const gone = () => {
    expect(screen.queryByRole('dialog')).toBeNull();
  };

  it('answers "Go back" on a change of path', async () => {
    const { ask, answers, go } = open();
    act(() => {
      ask('first');
    });
    await questionDialog();
    await go('/accounts');
    expect(answers).toEqual(['first:false']);
    gone();
  });

  it('stays open on a change of only the search part', async () => {
    const { ask, answers, go } = open();
    act(() => {
      ask('first');
    });
    await questionDialog();
    await go('/entries?book=shop');
    expect(answers).toEqual([]);
    expect(await questionDialog()).toBeVisible();
  });

  it('makes a second question wait for the first', async () => {
    const { user, ask, answers } = open();
    act(() => {
      ask('first');
      ask('second', SECOND);
    });
    await questionDialog();
    expect(screen.queryByRole('dialog', { name: 'Second' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Delete anyway' }));
    const second = await screen.findByRole('dialog', { name: 'Second' });
    // A second press of the same key must not answer the next question.
    await waitFor(() => {
      expect(within(second).getByRole('button', { name: 'Go back' })).toHaveFocus();
    });
    expect(answers).toEqual(['first:true']);
    await user.click(within(second).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(answers).toEqual(['first:true', 'second:false']);
    });
    gone();
  });

  it('answers "Go back" to the open one and the waiting one on a change of path', async () => {
    const { ask, answers, go } = open();
    act(() => {
      ask('first');
      ask('second', SECOND);
    });
    await questionDialog();
    await go('/accounts');
    expect(answers).toEqual(['first:false', 'second:false']);
    gone();
  });

  it('answers "Go back" on a change of path while the file still loads', async () => {
    const release = holdQueueFile();
    const { ask, answers, go } = open();
    act(() => {
      ask('first');
    });
    await go('/accounts');
    expect(answers).toEqual(['first:false']);
    await release();
    gone();
  });

  it('answers "Go back" when the host goes away while the file still loads', async () => {
    const release = holdQueueFile();
    const { ask, answers, unmount } = open();
    act(() => {
      ask('first');
    });
    unmount();
    await waitFor(() => {
      expect(answers).toEqual(['first:false']);
    });
    await release();
    gone();
  });

  it('keeps the order and the first focus for questions asked while the file loads', async () => {
    const release = holdQueueFile();
    const { user, ask, answers } = open();
    const opener = screen.getByRole('button', { name: 'Opener' });
    act(() => {
      opener.focus();
      ask('first');
      screen.getByRole('button', { name: 'Elsewhere' }).focus();
      ask('second', SECOND);
    });
    gone();
    await release();
    await user.click(within(await questionDialog()).getByRole('button', { name: 'Go back' }));
    const second = await screen.findByRole('dialog', { name: 'Second' });
    await user.click(within(second).getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => {
      expect(opener).toHaveFocus();
    });
    expect(answers).toEqual(['first:false', 'second:true']);
  });

  it('fails every waiting question when the file cannot load, and tries again later', async () => {
    const mend = breakQueueFile();
    const { ask, answers } = open();
    act(() => {
      ask('first');
      ask('second', SECOND);
    });
    await waitFor(() => {
      expect(answers).toEqual(['first:failed', 'second:failed']);
    });
    gone();
    mend();
    act(() => {
      ask('third');
    });
    expect(await questionDialog()).toBeVisible();
  });

  it('gives the focus to the opener of the last question only', async () => {
    const { user, ask, answers } = open();
    const opener = screen.getByRole('button', { name: 'Opener' });
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    act(() => {
      opener.focus();
      ask('first');
    });
    await user.click(within(await questionDialog()).getByRole('button', { name: 'Delete anyway' }));
    await waitFor(() => {
      expect(opener).toHaveFocus();
    });
    const onOpenerFocus = vi.fn();
    act(() => {
      elsewhere.focus();
    });
    opener.addEventListener('focus', onOpenerFocus);
    act(() => {
      ask('second');
    });
    await user.click(within(await questionDialog()).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(elsewhere).toHaveFocus();
    });
    expect(onOpenerFocus).not.toHaveBeenCalled();
    expect(answers).toEqual(['first:true', 'second:false']);
  });

  /** Answers a question whose opener is disabled meanwhile, as a button that saves is. */
  async function answerWhileDisabled() {
    const view = open();
    const opener = screen.getByRole('button', { name: 'Opener' });
    act(() => {
      opener.focus();
      view.ask('first');
      opener.setAttribute('disabled', '');
    });
    await view.user.click(within(await questionDialog()).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(view.answers).toEqual(['first:false']);
    });
    gone();
    expect(opener).not.toHaveFocus();
    const enable = () =>
      act(async () => {
        opener.removeAttribute('disabled');
        await Promise.resolve();
      });
    return { ...view, opener, enable };
  }

  it('gives the focus back when the disabled opener is enabled again', async () => {
    const { opener, enable } = await answerWhileDisabled();
    await enable();
    expect(opener).toHaveFocus();
  });

  it('leaves the focus where the person moved it while the opener was disabled', async () => {
    const { enable } = await answerWhileDisabled();
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    act(() => {
      elsewhere.focus();
    });
    await enable();
    expect(elsewhere).toHaveFocus();
  });

  it('gives nothing back after a change of path while the opener is disabled', async () => {
    const { opener, enable, go } = await answerWhileDisabled();
    await go('/accounts');
    await enable();
    expect(opener).not.toHaveFocus();
  });

  it('asks under StrictMode too', async () => {
    const { user, ask, answers } = open(true);
    act(() => {
      ask('first');
    });
    await user.click(within(await questionDialog()).getByRole('button', { name: 'Delete anyway' }));
    await waitFor(() => {
      expect(answers).toEqual(['first:true']);
    });
  });

  it('leaves the focus alone on a change of path', async () => {
    const { ask, answers, go } = open();
    const opener = screen.getByRole('button', { name: 'Opener' });
    act(() => {
      opener.focus();
      ask('first');
    });
    await questionDialog();
    await go('/accounts');
    expect(answers).toEqual(['first:false']);
    gone();
    expect(opener).not.toHaveFocus();
  });

  it('answers "Go back" when the host goes away, also to a question asked after', async () => {
    const { ask, answers, unmount } = open();
    act(() => {
      ask('first');
    });
    await questionDialog();
    unmount();
    ask('late');
    await waitFor(() => {
      expect(answers).toEqual(['first:false', 'late:false']);
    });
  });
});

const inDecember = { occurredOn: '2026-12-02' as CivilDate };

describe('bulk delete and filed returns', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
    window.sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // Tax is never turned on here: the question works with Tax off (story 117).
  function openEntries() {
    const base = memoryStart([
      ...ONBOARDED,
      ...BUSINESS_SEED,
      ...entrySeed([
        sale('a', { ...inDecember, title: 'Shop sale' }),
        purchase('b', { ...inDecember, title: 'Shop purchase' }),
        purchase('c', { ...inDecember, title: 'Home purchase', bookId: 'home' as BookId }),
      ]),
      taxFiling('december', {
        periodStart: '2026-12-01' as CivilDate,
        periodEnd: '2026-12-31' as CivilDate,
      }),
    ]);
    let result: StartupResult | undefined;
    const { router } = renderApp({
      path: '/entries',
      start: async () => (result ??= await base()),
    });
    const go = (to: string) => act(() => router.navigate(to));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const ids = async () => {
      if (result?.kind !== 'ready') throw new Error('not ready');
      const rows = await result.database.client.query<{ id: string }>(
        'SELECT id FROM entries ORDER BY id',
      );
      return rows.map((row) => row.id);
    };
    const remove = async (...titles: string[]) => {
      for (const title of titles) {
        await user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
      }
      await user.click(await screen.findByRole('button', { name: 'Delete' }));
    };
    return { user, ids, remove, go };
  }

  const all = ['a', 'b', 'c'];

  it('asks one question for the selection, then gives the usual result and Undo', async () => {
    const { user, ids, remove } = openEntries();
    await remove('Shop sale', 'Shop purchase', 'Home purchase');
    const question = await questionDialog();
    expect(question).toHaveTextContent(
      '2 entries are dated inside Dec 2026, which you already filed. Deleting them changes that return.',
    );
    expect(await ids()).toEqual(all);
    await user.click(within(question).getByRole('button', { name: 'Delete anyway' }));
    expect(await screen.findByText('Deleted 3 entries.')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await ids()).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await ids()).toEqual(all);
    });
  });

  it('counts one covered Entry out of several picked', async () => {
    const { remove } = openEntries();
    await remove('Shop sale', 'Home purchase');
    expect(await questionDialog()).toHaveTextContent(
      '1 entry is dated inside Dec 2026, which you already filed. Deleting it changes that return.',
    );
  });

  it('writes nothing, says nothing and keeps the selection on "Go back"', async () => {
    const { user, ids, remove } = openEntries();
    await remove('Shop sale', 'Home purchase');
    await user.click(within(await questionDialog()).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('[data-sonner-toast]')).toBeNull();
    expect(screen.getByText(/^2 selected/)).toBeVisible();
    // "Delete" is disabled while the write runs, question and all.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
    });
    expect(await ids()).toEqual(all);
  });

  it('writes nothing when the path changes before the question has loaded', async () => {
    const onLoad = vi.fn();
    const release = holdQueueFile(onLoad);
    const { ids, remove, go } = openEntries();
    await remove('Shop sale');
    // The question is asked: only then does the path change count.
    await waitFor(() => {
      expect(onLoad).toHaveBeenCalled();
    });
    await go('/accounts');
    await release();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await ids()).toEqual(all);
  });

  it('fails as usual when the dialog cannot load', async () => {
    const mend = breakQueueFile();
    try {
      const { ids, remove } = openEntries();
      await remove('Shop sale');
      expect(await screen.findByText('Could not delete the selected entries.')).toBeVisible();
      expect(await ids()).toEqual(all);
    } finally {
      mend();
    }
  });
});
