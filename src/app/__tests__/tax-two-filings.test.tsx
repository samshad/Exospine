// @vitest-environment jsdom
/** Plan §11 B9: two filings of one period are both listed, each with its own buttons. */
import { filedFiguresText, type TaxFiling } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cleanUp, setUp } from './helpers/filed-figures-screen';
import { type App, open, report } from './helpers/tax-filing-screen';
import { paidLinesShown } from './helpers/tax-payment-seed';
import {
  alone,
  blockOf,
  button,
  editing,
  filingButtons,
  marked,
  newer,
  NEWER,
  offered,
  older,
  OLDER,
  saveNote,
  saveOffered,
  stored,
  tileName,
  unmark,
} from './helpers/tax-two-filings';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));
vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(setUp);
afterEach(cleanUp);

const DATE_A = 'Filed on Oct 10, 2026';
const DATE_B = 'Filed on Oct 20, 2026';

/** Id order is the reverse of age, and the newer one is stored first. */
const two = () => open(undefined, { seed: [newer('a-new'), older('z-old')] });

const kept = async (app: App) =>
  app.run('SELECT id, filed_on, filed_figures, note FROM tax_filings ORDER BY created_at');
const row = (id: string, over: Partial<TaxFiling>) => {
  const { filedOn, figures } = stored(id, over);
  return { id, filed_on: filedOn, filed_figures: filedFiguresText(figures), note: over.note };
};

describe('two filings of one period (§11 B9)', () => {
  it('lists both, oldest first, each with its own buttons named by its date', async () => {
    two();
    await button(marked('Unmark', DATE_A));
    await waitFor(async () => {
      expect(await filingButtons()).toHaveLength(6);
    });
    const names = await filingButtons();
    const want = [
      marked('Record payment', DATE_A),
      marked('Edit Filing', DATE_A),
      marked('Unmark', DATE_A),
      marked('Record refund', DATE_B),
      marked('Edit Filing', DATE_B),
      marked('Unmark', DATE_B),
    ];
    want.forEach((name, index) => {
      expect(names[index]).toMatch(name);
    });
    const text = (await report()).textContent;
    expect(text.indexOf(DATE_A)).toBeGreaterThan(-1);
    expect(text.indexOf(DATE_A)).toBeLessThan(text.indexOf(DATE_B));
    expect(within(await report()).queryByText('Other filings in this period')).toBeNull();
    await tileName(/, Filed$/);
  });

  it('records and edits each filing with its own amount, date and note', async () => {
    const app = two();
    expect(await offered(app.user, marked('Record payment', DATE_A))).toBe('120.00');
    expect(await offered(app.user, marked('Record refund', DATE_B))).toBe('70.00');
    expect(await editing(app.user, marked('Edit Filing', DATE_A))).toEqual(['2026-10-10', 'Ref A']);
    expect(await editing(app.user, marked('Edit Filing', DATE_B))).toEqual(['2026-10-20', 'Ref B']);
    expect(await kept(app)).toEqual([row('z-old', OLDER), row('a-new', NEWER)]);
  });

  it.each([
    ['older', DATE_A, row('a-new', NEWER), 'Record refund', '70.00'],
    ['newer', DATE_B, row('z-old', OLDER), 'Record payment', '120.00'],
  ])(
    'unmarks only the %s one, and the period stays filed',
    async (_, date, left, record, amount) => {
      const app = two();
      await unmark(app.user, marked('Unmark', date));
      await waitFor(async () => {
        expect(await kept(app)).toEqual([left]);
      });
      // One filing alone: the names are as before.
      await waitFor(async () => {
        expect(await filingButtons()).toEqual([
          alone(record),
          alone('Edit Filing'),
          alone('Unmark'),
        ]);
      });
      expect(await offered(app.user, alone(record))).toBe(amount);
      await tileName(/, Filed$/);
    },
  );

  it('is not filed once both are unmarked', async () => {
    const app = two();
    await unmark(app.user, marked('Unmark', DATE_A));
    await app.user.click(await button(alone('Unmark')));
    await within(await report()).findByRole('region', { name: 'Already filed Q3 2026?' });
    expect(await filingButtons()).toEqual([]);
    expect(await kept(app)).toEqual([]);
    await waitFor(() => {
      expect(screen.queryByText(DATE_B)).toBeNull();
    });
    await tileName(/^(?!.*filed$)/i);
  });

  const SAME = 'Filed on Oct 15, 2026';
  const ON_ONE_DAY = { filedOn: '2026-10-15' as TaxFiling['filedOn'] };
  const sameDay = () =>
    open(undefined, { seed: [newer('a-new', ON_ONE_DAY), older('z-old', ON_ONE_DAY)] });

  it('adds "N of M" when the dates are equal, 1 being the older', async () => {
    const app = sameDay();
    expect(await offered(app.user, marked('Record payment', SAME, '1 of 2'))).toBe('120.00');
    expect(await offered(app.user, marked('Record refund', SAME, '2 of 2'))).toBe('70.00');
    expect(await editing(app.user, marked('Edit Filing', SAME, '1 of 2'))).toEqual([
      '2026-10-15',
      'Ref A',
    ]);
    expect(await editing(app.user, marked('Edit Filing', SAME, '2 of 2'))).toEqual([
      '2026-10-15',
      'Ref B',
    ]);
    await button(marked('Unmark', SAME, '1 of 2'));
    await button(marked('Unmark', SAME, '2 of 2'));
  });

  it.each([
    ['1 of 2', 'a-new'],
    ['2 of 2', 'z-old'],
  ])('unmarking "%s" of equal dates removes that one only', async (place, left) => {
    const app = sameDay();
    await unmark(app.user, marked('Unmark', SAME, place));
    await waitFor(async () => {
      expect(await app.run('SELECT id FROM tax_filings')).toEqual([{ id: left }]);
    });
    await button(alone('Unmark'));
  });

  it.each([
    ['of the newer date', two, [DATE_A], [DATE_B]],
    ['"2 of 2" of equal dates', sameDay, [SAME, '1 of 2'], [SAME, '2 of 2']],
  ])('saves the refund on the filing %s, and shows it there only', async (_, start, old, young) => {
    const app = start();
    await saveOffered(app.user, marked('Record refund', ...young));
    await waitFor(async () => {
      expect(
        await app.run(
          "SELECT tax_filing_id, amount, direction FROM entries WHERE kind = 'tax-settlement'",
        ),
      ).toEqual([{ tax_filing_id: 'a-new', amount: 7000, direction: 'inflow' }]);
    });
    await waitFor(() => {
      expect(paidLinesShown()).toEqual(['Received $70.00 CAD']);
    });
    const its = await blockOf(marked('Unmark', ...young));
    expect(within(its).getByText('Received $70.00 CAD')).toBeVisible();
    const other = await blockOf(marked('Unmark', ...old));
    expect(within(other).queryByText(/^(Paid|Received) /)).toBeNull();
  });

  it.each([
    ['of the newer date', two, [DATE_B], {}],
    ['"2 of 2" of equal dates', sameDay, [SAME, '2 of 2'], ON_ONE_DAY],
  ])('saves the edit on the filing %s only', async (_, start, young, over) => {
    const app = start();
    await saveNote(app.user, marked('Edit Filing', ...young), 'Ref C');
    await waitFor(async () => {
      expect(await kept(app)).toEqual([
        row('z-old', { ...OLDER, ...over }),
        row('a-new', { ...NEWER, ...over, note: 'Ref C' }),
      ]);
    });
  });
});
