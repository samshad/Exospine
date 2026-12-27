import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useFiledQuestion } from '@/db/hooks/filed-question-port';
import type { FiledQuestion } from '@/domain';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { FiledQuestionHost } from '../FiledQuestionHost';

const q = (title: string): FiledQuestion => ({
  title,
  text: 'Text',
  confirm: 'Change anyway',
  cancel: 'Go back',
});

/** `Save` asks twice, `mode` says how the second question comes. */
function Asker({ mode }: { mode: 'same write' | 'both wait' | 'second write' }) {
  const ask = useFiledQuestion();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const opener = document.activeElement;
    setBusy(true);
    if (mode === 'both wait') {
      await Promise.all([ask(q('One'), opener), ask(q('Two'), opener)]);
    } else {
      await ask(q('One'), opener);
      // A second write starts now: it takes what has the focus, as `useReadThenWrite` does.
      const now = document.activeElement;
      await ask(q('Two'), mode === 'same write' ? opener : now === document.body ? null : now);
    }
    setBusy(false);
  };
  return (
    <button type="button" disabled={busy} onClick={() => void run()}>
      Save
    </button>
  );
}

it.each(['same write', 'both wait', 'second write'] as const)(
  'gives the focus back after Go back on two questions: %s',
  async (mode) => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <FiledQuestionHost>
          <Asker mode={mode} />
        </FiledQuestionHost>
      </MemoryRouter>,
    );
    screen.getByRole('button', { name: 'Save' }).focus();
    await user.keyboard('{Enter}');
    for (const title of ['One', 'Two']) {
      await screen.findByRole('dialog', { name: title });
      screen
        .getByRole('button', {
          name: title === 'One' && mode !== 'both wait' ? 'Change anyway' : 'Go back',
        })
        .focus();
      await user.keyboard('{Enter}');
    }
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
    });
  },
);

/** Each row opens a dialog that closes as its write asks. */
function Rows() {
  const ask = useFiledQuestion();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <main>
      {['Row 1', 'Row 5'].map((name) => (
        <button
          key={name}
          type="button"
          onClick={() => {
            setOpen(name);
          }}
        >
          {name}
        </button>
      ))}
      {open !== null && (
        <Dialog open>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>{open}</DialogTitle>
            <button
              type="button"
              onClick={(event) => {
                const opener = event.currentTarget;
                setOpen(null);
                setTimeout(() => void ask(q('Filed'), opener));
              }}
            >
              Save
            </button>
          </DialogContent>
        </Dialog>
      )}
    </main>
  );
}

it('gives the focus back to the row of this question, not of an earlier one', async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <FiledQuestionHost>
        <Rows />
      </FiledQuestionHost>
    </MemoryRouter>,
  );
  for (const row of ['Row 1', 'Row 5']) {
    await user.click(screen.getByRole('button', { name: row }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('dialog', { name: 'Filed' });
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: row })).toHaveFocus();
    });
  }
});
