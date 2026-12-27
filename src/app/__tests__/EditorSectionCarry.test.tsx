import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

// Two test-only sections: one on both forms, one on the Entry form only (no stored field is written).
interface TextSlice {
  text: string;
}
interface TextViewProps {
  slice: TextSlice;
  setSlice: (slice: TextSlice) => void;
}

function textSection(id: string, label: string, forms: 'both' | 'entry', row: number) {
  function View({ slice, setSlice }: TextViewProps) {
    return (
      <div>
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          value={slice.text}
          onChange={(event) => {
            setSlice({ text: event.target.value });
          }}
        />
      </div>
    );
  }
  return {
    id,
    forms,
    slot: 'details',
    row,
    place: 0,
    fields: ['seriesId'],
    focusTarget: `#${id}`,
    start: (): TextSlice => ({ text: '' }),
    dirty: (slice: TextSlice, initial: TextSlice) => slice.text !== initial.text,
    validate: (): Record<string, string> => ({}),
    patch: (slice: TextSlice) => ({ seriesId: slice.text === '' ? null : slice.text }),
    View,
  };
}

const bothSection = textSection('test-both', 'Test shared', 'both', 12);
const entryOnlySection = textSection('test-entry-only', 'Test entry only', 'entry', 13);

vi.mock('@/features/entries/hooks/sections/registry', async (importOriginal) => {
  const original = await importOriginal<{ EDITOR_SECTIONS: readonly object[] }>();
  return {
    get EDITOR_SECTIONS() {
      return [...original.EDITOR_SECTIONS, bothSection, entryOnlySection];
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

const SEED = [...ONBOARDED, accountStatement(testAccount())];

async function openNew() {
  renderApp({ path: '/entries/new', start: memoryStart(SEED) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Test shared');
  return { user, dialog };
}

async function switchTo(
  user: ReturnType<typeof userEvent.setup>,
  from: HTMLElement,
  tab: string,
  name = 'New entry',
) {
  await user.click(within(from).getByRole('tab', { name: tab }));
  const next = await screen.findByRole('dialog', { name });
  await within(next).findByLabelText('Test shared');
  return next;
}

describe('Sections on a switch between the Entry and Transfer forms', () => {
  it('a both-forms slice carries to Transfer and back', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Test shared'), 'one');
    const transfer = await switchTo(user, dialog, 'Transfer');
    expect(within(transfer).getByLabelText('Test shared')).toHaveValue('one');
    await user.type(within(transfer).getByLabelText('Test shared'), 'two');
    const back = await switchTo(user, transfer, 'Expense');
    expect(within(back).getByLabelText('Test shared')).toHaveValue('onetwo');
  });

  it('an Entry-only section starts fresh after a round trip', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Test entry only'), 'gone');
    const transfer = await switchTo(user, dialog, 'Transfer');
    expect(within(transfer).queryByLabelText('Test entry only')).toBeNull();
    const back = await switchTo(user, transfer, 'Expense');
    expect(within(back).getByLabelText('Test entry only')).toHaveValue('');
  });

  it('backing out of a conversion keeps the Entry-only section and takes the Transfer edit', async () => {
    renderApp({
      path: '/entries/entry-1',
      start: memoryStart([...SEED, ...entrySeed([testEntry()])]),
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.type(await within(dialog).findByLabelText('Test shared'), 'one');
    await user.type(within(dialog).getByLabelText('Test entry only'), 'kept');
    const converting = await switchTo(user, dialog, 'Transfer', 'Edit entry');
    await user.type(within(converting).getByLabelText('Test shared'), 'two');
    const back = await switchTo(user, converting, 'Expense', 'Edit entry');
    expect(within(back).getByLabelText('Test shared')).toHaveValue('onetwo');
    expect(within(back).getByLabelText('Test entry only')).toHaveValue('kept');
  });
});
