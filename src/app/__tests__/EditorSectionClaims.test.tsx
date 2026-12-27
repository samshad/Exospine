import type { StartupResult } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { Entry, LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

// A test-only section that CLAIMS `taxLabel` (it writes it from `patch`, though `fields` does not
// list it) and hands a data request to the save when its text is "gone".
interface Slice {
  text: string;
}

// What `writes` was handed, newest last.
const handed: { built: Pick<Entry, 'id' | 'amount'>; stored: Pick<Entry, 'id'> | null }[] = [];

const claimSection = {
  id: 'test-claim',
  forms: 'entry',
  slot: 'details',
  row: 12,
  place: 0,
  fields: ['seriesId'],
  claims: ['taxLabel'],
  focusTarget: '#test-claim',
  start: (): Slice => ({ text: '' }),
  dirty: (slice: Slice, initial: Slice) => slice.text !== initial.text,
  validate: () => ({}),
  patch: (slice: Slice) => ({ seriesId: 'claimed-series', taxLabel: `claimed ${slice.text}` }),
  writes: (slice: Slice, built: Pick<Entry, 'id' | 'amount'>, stored: Pick<Entry, 'id'> | null) => {
    handed.push({ built, stored });
    return slice.text === 'gone'
      ? [
          {
            type: 'loan-follow',
            loanId: 'no-such-loan' as LoanId,
            stored: null,
            next: { kind: 'loan-payment', amount: built.amount },
          },
        ]
      : [];
  },
  View: ({ slice, setSlice }: { slice: Slice; setSlice: (slice: Slice) => void }) => (
    <div>
      <label htmlFor="test-claim">Claim text</label>
      <input
        id="test-claim"
        value={slice.text}
        onChange={(event) => {
          setSlice({ text: event.target.value });
        }}
      />
    </div>
  ),
};

vi.mock('@/features/entries/hooks/sections/registry', async (importOriginal) => {
  const original = await importOriginal<{ EDITOR_SECTIONS: readonly object[] }>();
  return {
    get EDITOR_SECTIONS() {
      return [...original.EDITOR_SECTIONS, claimSection];
    },
  };
});

beforeEach(() => {
  handed.length = 0;
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

type Row = Record<string, string | number | null>;

function open() {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    accountStatement(testAccount()),
    ...entrySeed([testEntry({ title: 'Lunch', taxLabel: 'old' })]),
  ]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  renderApp({ path: '/entries/entry-1', start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = () =>
    opened[0]?.client.query<Row>('SELECT id, series_id, tax_label, title FROM entries') ??
    Promise.resolve([]);
  return { user, rows };
}

describe('Section claims and write requests', () => {
  it('an edit writes a claimed field the section does not list in `fields`', async () => {
    const { user, rows } = open();
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.type(await within(dialog).findByLabelText('Claim text'), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toMatchObject([
        { id: 'entry-1', series_id: 'claimed-series', tax_label: 'claimed x', title: 'Lunch' },
      ]);
    });
  });

  it('hands the sections the Entry as it will be saved and the stored one', async () => {
    const { user, rows } = open();
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.type(await within(dialog).findByLabelText('Claim text'), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toMatchObject([{ tax_label: 'claimed x' }]);
    });
    expect(handed.at(-1)).toMatchObject({
      built: { id: 'entry-1', amount: 1200 },
      stored: { id: 'entry-1' },
    });
  });

  it('a refused write request saves nothing, the Entry included', async () => {
    const { user, rows } = open();
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.type(await within(dialog).findByLabelText('Claim text'), 'gone');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(handed.length).toBeGreaterThan(0);
    });
    expect(await rows()).toMatchObject([{ series_id: null, tax_label: 'old' }]);
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
  });
});
