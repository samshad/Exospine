import type { StartupResult } from '@/db';
import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

// Two test-only sections that each ask a question at Save. Their ids sort opposite to their
// rows, so the dialog order below is the row order (Q-B on row 13 place 0, then Q-A on row 13 place 1, both after the Tax section at row 12).
function Plain({ label }: { label: string }) {
  return <p>{label}</p>;
}

function asking(title: string) {
  return {
    title,
    text: 'Test question',
    choices: [
      { kind: 'answer', label: 'Use it', answer: 'use' },
      { kind: 'back', label: 'Go back' },
    ],
    safe: 1,
  };
}

const sectionA = {
  id: 'test-a',
  forms: 'entry',
  slot: 'details',
  row: 13,
  place: 1,
  fields: ['seriesId'],
  focusTarget: 'p',
  start: () => ({}),
  dirty: () => false,
  validate: () => ({}),
  patch: (_slice: object, _core: object, answer: string | null) => ({
    seriesId: answer === 'use' ? 'asked-a' : 'plain-a',
  }),
  question: () => asking('Question A'),
  View: () => <Plain label="Section A" />,
};

const sectionB = {
  ...sectionA,
  id: 'test-b',
  slot: 'details',
  row: 13,
  place: 0,
  fields: ['taxLabel'],
  patch: (_slice: object, _core: object, answer: string | null) => ({
    taxLabel: answer === 'use' ? 'asked-b' : 'plain-b',
  }),
  question: () => asking('Question B'),
  View: () => <Plain label="Section B" />,
};

// Asks only for an amount of 7, and its answer breaks the Entry (an Account that does not exist): the build
// after the answers fails.
const sectionC = {
  ...sectionA,
  id: 'test-c',
  row: 20,
  fields: ['accountId'],
  patch: (_slice: object, _core: object, answer: string | null) =>
    answer === 'use' ? { accountId: 'no-such-account' } : {},
  question: (_slice: object, core: { core: { amountText: string } }) =>
    core.core.amountText === '7' ? asking('Question C') : null,
  View: () => <Plain label="Section C" />,
};

vi.mock('@/features/entries/hooks/sections/registry', async (importOriginal) => {
  const original = await importOriginal<{ EDITOR_SECTIONS: readonly object[] }>();
  return {
    get EDITOR_SECTIONS() {
      return [...original.EDITOR_SECTIONS, sectionA, sectionB, sectionC];
    },
  };
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

type Row = Record<string, string | number | null>;

function open() {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...ONBOARDED, accountStatement(testAccount()), ...entrySeed([])]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  renderApp({ path: '/entries/new', start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = () =>
    opened[0]?.client.query<Row>('SELECT series_id, tax_label, amount FROM entries') ??
    Promise.resolve([]);
  return { user, rows };
}

type User = ReturnType<typeof userEvent.setup>;

async function ready(user: User, amount: string | null) {
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByText('Section A');
  if (amount !== null) {
    await user.type(within(dialog).getByLabelText('Amount'), amount);
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  }
  return dialog;
}

async function answerFirst(user: User, title: string, choice: string) {
  const ask = await screen.findByRole('dialog', { name: title });
  await user.click(within(ask).getByRole('button', { name: choice }));
}

describe('Section questions at Save', () => {
  it('asks only once the form is valid', async () => {
    const { user, rows } = open();
    const dialog = await ready(user, null);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Enter an amount above zero')).toBeVisible();
    expect(screen.queryByRole('dialog', { name: /Question/ })).not.toBeInTheDocument();
    expect(await rows()).toEqual([]);
  });

  it('saves what the answer decides', async () => {
    const { user, rows } = open();
    const dialog = await ready(user, '5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await answerFirst(user, 'Question B', 'Use it');
    await answerFirst(user, 'Question A', 'Use it');
    await waitFor(async () => {
      expect(await rows()).toMatchObject([
        { series_id: 'asked-a', tax_label: 'asked-b', amount: 500 },
      ]);
    });
  });

  it('asks two questions in row order', async () => {
    const { user, rows } = open();
    const dialog = await ready(user, '5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    // Row 2 (test-b) comes before row 12 (test-a), though its id sorts later.
    const first = await screen.findByRole('dialog', { name: 'Question B' });
    expect(screen.queryByRole('dialog', { name: 'Question A' })).not.toBeInTheDocument();
    await user.click(within(first).getByRole('button', { name: 'Use it' }));
    await answerFirst(user, 'Question A', 'Go back');
    expect(await rows()).toEqual([]);
  });

  it('Go back on either question writes nothing and keeps every edit', async () => {
    const { user, rows } = open();
    const dialog = await ready(user, '5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await answerFirst(user, 'Question B', 'Go back');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Question/ })).not.toBeInTheDocument();
    });
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('5');
    expect(await rows()).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await answerFirst(user, 'Question B', 'Use it');
    await answerFirst(user, 'Question A', 'Go back');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('5');
    expect(await rows()).toEqual([]);
    // Save still works afterwards.
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await answerFirst(user, 'Question B', 'Use it');
    await answerFirst(user, 'Question A', 'Use it');
    await waitFor(async () => {
      expect(await rows()).toHaveLength(1);
    });
  });

  it('closing a question writes nothing and keeps every edit', async () => {
    const { user, rows } = open();
    const dialog = await ready(user, '5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByRole('dialog', { name: 'Question B' });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Question/ })).not.toBeInTheDocument();
    });
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('5');
    expect(await rows()).toEqual([]);
  });

  it('focus returns to the editor after Go back and after Escape on a question', async () => {
    const { user, rows } = open();
    const dialog = await ready(user, '5');
    const save = within(dialog).getByRole('button', { name: 'Save' });
    await user.click(save);
    await answerFirst(user, 'Question B', 'Go back');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Question/ })).not.toBeInTheDocument();
    });
    // The control last used in the editor (Save, which asked) gets the focus back.
    await waitFor(() => {
      expect(save).toHaveFocus();
    });
    await user.click(within(dialog).getByLabelText('Amount'));
    await user.click(save);
    await screen.findByRole('dialog', { name: 'Question B' });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Question/ })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(save).toHaveFocus();
    });
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('5');
    expect(await rows()).toEqual([]);
  });

  it('an answer that breaks the build shows the error and focuses it', async () => {
    const { user, rows } = open();
    const dialog = await ready(user, '7');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await answerFirst(user, 'Question B', 'Use it');
    await answerFirst(user, 'Question A', 'Use it');
    await answerFirst(user, 'Question C', 'Use it');
    expect(await within(dialog).findByText('Choose an account')).toBeVisible();
    await waitFor(() => {
      expect(within(dialog).getAllByRole('combobox')[0]).toHaveFocus();
    });
    expect(await rows()).toEqual([]);
  });

  it('the safe choice has the focus when a question opens', async () => {
    const { user } = open();
    const dialog = await ready(user, '5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const ask = await screen.findByRole('dialog', { name: 'Question B' });
    expect(within(ask).getByRole('button', { name: 'Go back' })).toHaveFocus();
  });
});
