// @vitest-environment jsdom
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { bookSeed } from '@/db/testing';
import { testTaxFiling } from '@/db/testing/tax-filing-fixture';
import { type BookId, buildDeleteBundle, type CivilDate, utcMillis } from '@/domain';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pressAt } from '@/test/press-at';

import { useBookScopeStore } from '../state/book-scope-store';
import { SHOP } from './helpers/tax-entry-seed';
import {
  type App,
  closed,
  CONSULTING,
  filed,
  MARK,
  markButton,
  OLD,
  open,
  PAGE,
  press,
  q3,
  report,
  section,
} from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

/** `bookSeed` stores every Book as active. */
const ARCHIVE_OLD = { sql: "UPDATE books SET is_archived = 1 WHERE id = 'old'", params: [] };

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

type Section = Awaited<ReturnType<typeof section>>;

const listHeading = (filing: Section) =>
  within(filing).queryByRole('heading', { level: 4, name: 'Other filings in this period' });
/** The words of each row, without its buttons. */
const rows = (filing: Section) =>
  within(filing)
    .queryAllByRole('listitem')
    .map((row) => [...row.querySelectorAll('p')].map((line) => line.textContent));
const names = (filing: Section) =>
  within(filing)
    .queryAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent);
const pair = (period: string, book = 'all business Books') => [
  `Edit Filing, ${period}, ${book}`,
  `Unmark, ${period}, ${book}`,
];

const Q3_DATES = {
  periodStart: '2026-07-01' as CivilDate,
  periodEnd: '2026-09-30' as CivilDate,
};
const OWN_EDIT = 'Edit Filing, Q3 2026, all business Books';
const NOTE_LABEL = 'Confirmation number or note (optional)';

const startEdit = async (
  app: App,
  { heading = /Q3 2026|^Filed on/, name = OWN_EDIT, title = 'Edit Filing (Q3 2026)' } = {},
) => {
  await app.user.click(within(await section(heading)).getByRole('button', { name }));
  return screen.findByRole('dialog', { name: title });
};
const dateInput = () => within(screen.getByRole('dialog')).getByLabelText('Pick a date');
const noteBox = () => within(screen.getByRole('dialog')).getByLabelText(NOTE_LABEL);
const typeDate = (value: string) => {
  fireEvent.change(dateInput(), { target: { value } });
};
/** Every column of every stored filing. */
const stored = async (app: App) =>
  (await app.run('SELECT * FROM tax_filings ORDER BY id')) as Record<string, unknown>[];

describe('editing a filing', () => {
  it('adds the number later and keeps everything else of the filing', async () => {
    const app = open(PAGE, {
      seed: [
        ...bookSeed([CONSULTING]),
        filed('shop', '2026-07-01', '2026-09-30', { bookId: SHOP.id, taxLabel: 'HST' }),
      ],
    });
    const listed = { name: 'Edit Filing, Q3 2026, Shop' };
    await section('Ready to file Q3 2026?');
    const [before] = await stored(app);
    const shown = await startEdit(app, listed);
    expect(within(shown).getByText('Jul 1, 2026 – Sep 30, 2026')).toBeInTheDocument();
    expect(within(shown).getByText('Covers: Shop')).toBeInTheDocument();
    expect(dateInput()).toHaveValue('2026-10-15');
    expect(noteBox()).toHaveValue('');
    expect(within(shown).queryByRole('button', { name: 'Mark Filed' })).toBeNull();

    await app.user.type(noteBox(), ' Ref 9 ');
    await press(app, 'Save Changes');
    await closed();
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    await within(await report()).findByText('Ref 9');
    const after = await stored(app);
    expect(after).toEqual([{ ...before, note: 'Ref 9', updated_at: after[0]?.updated_at }]);
    expect(after[0]?.updated_at).not.toEqual(before?.updated_at);
  });

  it('changes the date, which the section then shows', async () => {
    const app = open(PAGE, { seed: [q3({ note: 'Ref 1' })] });
    await startEdit(app);
    expect(noteBox()).toHaveValue('Ref 1');
    typeDate('2026-10-01');
    await press(app, 'Save Changes');
    await closed();
    await section('Filed on Oct 1, 2026');
    expect(await app.rows()).toEqual([
      expect.objectContaining({ filed_on: '2026-10-01', note: 'Ref 1' }),
    ]);
  });

  /** A filing of June and July, listed on the shop's third quarter. */
  const openCrossing = async () => {
    const app = open('/reports/tax?period=2026-Q3&book=shop', {
      seed: [...bookSeed([CONSULTING]), filed('crossing', '2026-06-01', '2026-07-31')],
    });
    const name = 'Edit Filing, Jun 1, 2026 – Jul 31, 2026, all business Books';
    const title = 'Edit Filing (Jun 1, 2026 – Jul 31, 2026)';
    const shown = await startEdit(app, { name, title });
    return { app, shown };
  };

  it.each(['2026-05-31', '2026-12-13'])('refuses the filing date %s', async (value) => {
    const { app } = await openCrossing();
    typeDate(value);
    await press(app, 'Save Changes');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pick a date from Jun 1, 2026 to today.',
    );
    expect(dateInput()).toHaveFocus();
    expect(await app.rows()).toEqual([expect.objectContaining({ filed_on: '2026-10-15' })]);
  });

  it("keeps the filing's own dates and Book on a page with another period and pick", async () => {
    const { app, shown } = await openCrossing();
    expect(within(shown).getByText('Jun 1, 2026 – Jul 31, 2026')).toBeInTheDocument();
    expect(within(shown).getByText('Covers: all business Books')).toBeInTheDocument();
    // Before the page's quarter begins, and inside the filing.
    typeDate('2026-06-15');
    await press(app, 'Save Changes');
    await closed();
    expect(await app.rows()).toEqual([
      {
        period_start: '2026-06-01',
        period_end: '2026-07-31',
        filed_on: '2026-06-15',
        book_id: null,
        note: null,
      },
    ]);
  });

  it('edits a filing of an archived Book', async () => {
    const app = open(PAGE, {
      seed: [...bookSeed([OLD]), ARCHIVE_OLD, q3({ bookId: OLD.id })],
    });
    await startEdit(app, { name: 'Edit Filing, Q3 2026, Old Studio' });
    await app.user.type(noteBox(), 'By post');
    await press(app, 'Save Changes');
    await closed();
    expect(await app.rows()).toEqual([expect.objectContaining({ note: 'By post' })]);
  });

  const unmarkBehind = (app: App) =>
    app.controlled.write(
      deleteBundleStatements(
        buildDeleteBundle(
          [{ type: 'tax-filing', filing: testTaxFiling('q3', Q3_DATES), bookName: null }],
          utcMillis(Date.now()),
          'gone',
        ),
      ),
    );

  it('does not bring back a filing that was unmarked meanwhile, and says so', async () => {
    const app = open(PAGE, { seed: [q3()] });
    await startEdit(app);
    await app.user.type(noteBox(), 'Ref 9');
    await unmarkBehind(app);
    await press(app, 'Save Changes');
    expect(
      await screen.findByText(
        'Could not save filing: it was unmarked. You can restore it in Recently Deleted.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Edit Filing (Q3 2026)' })).toBeInTheDocument();
    expect(noteBox()).toHaveValue('Ref 9');
    expect(await app.rows()).toEqual([]);
    expect(await app.run('SELECT id FROM recently_deleted')).toEqual([{ id: 'gone:q3' }]);

    // Its "Edit Filing" has gone with the row, so the focus goes to the heading.
    await press(app, 'Cancel');
    await closed();
    await waitFor(async () => {
      const filing = await section('Ready to file Q3 2026?');
      expect(within(filing).getByRole('heading', { level: 3 })).toHaveFocus();
    });
  });

  it('shows the toast of a failed save and keeps the date and the note', async () => {
    const app = open(PAGE, { seed: [q3()] });
    await startEdit(app);
    typeDate('2026-10-01');
    await app.user.type(noteBox(), 'Ref 9');
    app.controlled.stop();
    await press(app, 'Save Changes');
    expect(await screen.findByText(/^Could not save filing: /)).toBeInTheDocument();
    expect(dateInput()).toHaveValue('2026-10-01');
    expect(noteBox()).toHaveValue('Ref 9');
  });

  it('stays quiet for a save that is kept, and a new press saves it', async () => {
    const app = open(PAGE, { seed: [q3()] });
    await startEdit(app);
    await app.user.type(noteBox(), 'Ref 9');
    await app.run(`CREATE TRIGGER no_edit BEFORE UPDATE ON tax_filings
      BEGIN SELECT RAISE(ABORT, 'storage full'); END`);
    await press(app, 'Save Changes');
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(screen.queryByText(/^Could not save filing/)).toBeNull();
    expect(noteBox()).toHaveValue('Ref 9');
    await app.run('DROP TRIGGER no_edit');
    await press(app, 'Save Changes');
    await closed();
    expect(await app.rows()).toEqual([expect.objectContaining({ note: 'Ref 9' })]);
  });

  const editButton = async () =>
    within(await section(/^Filed on/)).getByRole('button', { name: OWN_EDIT });

  it('answers no second press on the spot of "Save Changes", with the focus on that "Edit Filing"', async () => {
    const app = open(PAGE, { seed: [q3()] });
    const dialog = await startEdit(app);
    typeDate('2026-10-01');
    pressAt(within(dialog).getByRole('button', { name: 'Save Changes' }), 100, 100);
    await closed();
    await section('Filed on Oct 1, 2026');
    await waitFor(async () => {
      expect(await editButton()).toHaveFocus();
    });
    pressAt(await editButton(), 100, 100);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await editButton()).toHaveFocus();
    pressAt(await editButton(), 125, 100);
    expect(
      await screen.findByRole('dialog', { name: 'Edit Filing (Q3 2026)' }),
    ).toBeInTheDocument();
  });

  it('gives focus back to "Edit Filing" after Cancel, Escape and the close', async () => {
    const app = open(PAGE, { seed: [q3()] });
    const leave = [
      () => press(app, 'Cancel'),
      () => app.user.keyboard('{Escape}'),
      () => press(app, 'Close'),
    ];
    for (const close of leave) {
      await startEdit(app);
      await close();
      await closed();
      await waitFor(async () => {
        expect(await editButton()).toHaveFocus();
      });
    }
  });
});

describe('"Edit Filing" beside "already marked as filed"', () => {
  const mine = () => q3({ filedOn: '2026-10-02' as CivilDate, note: 'Theirs' });

  /** The dialog for Q3, refused because the same return was recorded meanwhile. */
  const refused = async () => {
    const app = open();
    await app.user.click(await markButton());
    await app.user.type(
      await within(await screen.findByRole('dialog')).findByLabelText(NOTE_LABEL),
      'Mine',
    );
    await app.controlled.write([mine()]);
    await press(app, 'Mark Filed');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This period is already marked as filed.');
    return app;
  };

  it('opens the filing on record, and the focus ends on the heading after Cancel', async () => {
    const app = await refused();
    const before = screen.getByRole('dialog');
    // Where focus was sent outside a dialog. The new dialog's trap takes it straight back, so
    // only the attempt can be seen.
    const outside: Element[] = [];
    const watch = (event: FocusEvent) => {
      const next = event.relatedTarget as Element | null;
      if (next !== null && next.closest('[role="dialog"]') === null) outside.push(next);
    };
    document.addEventListener('focusout', watch, true);
    await press(app, 'Edit Filing');
    const shown = await screen.findByRole('dialog', { name: 'Edit Filing (Q3 2026)' });
    // Another dialog, so its press guard starts again.
    expect(shown).not.toBe(before);
    expect(shown).toHaveClass('*:press-guard');
    expect(dateInput()).toHaveValue('2026-10-02');
    expect(noteBox()).toHaveValue('Theirs');
    expect(within(shown).queryByRole('alert')).toBeNull();
    // The replaced dialog closes a tick later.
    await act(() => vi.advanceTimersByTimeAsync(100));
    document.removeEventListener('focusout', watch, true);
    expect(outside).toEqual([]);
    expect(shown).toContainElement(document.activeElement as HTMLElement);

    await press(app, 'Cancel');
    await closed();
    await waitFor(async () => {
      const filing = await section('Filed on Oct 2, 2026');
      expect(within(filing).getByRole('heading', { level: 3 })).toHaveFocus();
    });
  });

  it('saves into the filing on record', async () => {
    const app = await refused();
    await press(app, 'Edit Filing');
    await screen.findByRole('dialog', { name: 'Edit Filing (Q3 2026)' });
    await app.user.clear(noteBox());
    await app.user.type(noteBox(), 'Both');
    await press(app, 'Save Changes');
    await closed();
    expect(await app.rows()).toEqual([
      expect.objectContaining({ filed_on: '2026-10-02', note: 'Both' }),
    ]);
  });

  it('only takes the alert away when that filing has gone meanwhile', async () => {
    const app = await refused();
    await app.controlled.write([{ sql: 'DELETE FROM tax_filings', params: [] }]);
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    await screen.findByRole('heading', { name: 'Ready to file Q3 2026?', hidden: true });
    await press(app, 'Edit Filing');
    expect(screen.queryByRole('alert')).toBeNull();
    const shown = screen.getByRole('dialog', { name: MARK });
    expect(shown).toContainElement(document.activeElement as HTMLElement);
    expect(noteBox()).toHaveValue('Mine');
    await press(app, 'Mark Filed');
    await closed();
    expect(await app.rows()).toEqual([expect.objectContaining({ note: 'Mine' })]);
  });
});

describe('the other filings of a period', () => {
  it('lists months filed one by one, and still takes a filing of the whole quarter', async () => {
    const app = open('/reports/tax?period=2026-Q1&book=all', {
      seed: [
        filed('mar', '2026-03-01', '2026-03-31'),
        filed('jan', '2026-01-01', '2026-01-31', { note: 'Ref 1' }),
        filed('feb', '2026-02-01', '2026-02-28'),
      ],
    });
    const filing = await section('Q1 2026 is already filed');
    expect(listHeading(filing)).toBeInTheDocument();
    const months = [
      ['Jan 2026', 'Filed on Oct 15, 2026', 'Ref 1'],
      ['Feb 2026', 'Filed on Oct 15, 2026'],
      ['Mar 2026', 'Filed on Oct 15, 2026'],
    ];
    // One business Book in total: no "Covers:" line.
    expect(rows(filing)).toEqual(months);
    const listed = [...pair('Jan 2026'), ...pair('Feb 2026'), ...pair('Mar 2026')];
    expect(names(filing)).toEqual(['Mark Q1 2026 as Filed', ...listed]);
    expect(within(filing).getAllByRole('button', { name: /^Edit Filing, / })[0]).toHaveTextContent(
      /^Edit Filing$/,
    );

    // One guard holds the button and the list, and the button stands directly in it.
    const mark = within(filing).getByRole('button', { name: 'Mark Q1 2026 as Filed' });
    expect(mark.parentElement).toHaveClass('press-guard');
    expect(mark.parentElement).toContainElement(within(filing).getByRole('list'));
    expect(mark.parentElement).not.toContainElement(
      within(filing).getByRole('heading', { level: 3 }),
    );

    await app.user.click(mark);
    await press(app, 'Mark Filed');
    await closed();
    const after = await section('Filed on Dec 12, 2026');
    expect(rows(after)).toEqual(months);
    expect(names(after)).toEqual([...pair('Q1 2026'), ...listed]);
  });

  it('has the two buttons of its own filing under the note', async () => {
    open('/reports/tax?period=2026-Q3&book=all', { seed: [q3({ note: 'Ref 123' })] });
    const filing = await section('Filed on Oct 15, 2026');
    expect(names(filing)).toEqual([
      'Record payment, Q3 2026, all business Books',
      ...pair('Q3 2026'),
    ]);
    const note = within(filing).getByText('Ref 123');
    const edit = within(filing).getByRole('button', { name: /^Edit Filing/ });
    expect(note.compareDocumentPosition(edit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(edit.closest('.press-guard')).not.toBeNull();
    expect(edit.closest('.press-guard')).not.toContainElement(note);
    expect(listHeading(filing)).toBeNull();
    expect(within(filing).queryByRole('list')).toBeNull();
  });

  it("lists a filing for all Books with the shop in view, not as the shop's own", async () => {
    open('/reports/tax?period=2026-Q3&book=shop', { seed: [...bookSeed([CONSULTING]), q3()] });
    const filing = await section('Q3 2026 is already filed');
    expect(rows(filing)).toEqual([
      ['Q3 2026', 'Covers: all business Books', 'Filed on Oct 15, 2026'],
    ]);
    expect(names(filing)).toEqual([MARK, ...pair('Q3 2026')]);
  });

  it('names two Books on one period apart, an archived one as any other', async () => {
    open('/reports/tax?period=2026-Q3&book=all', {
      seed: [
        ...bookSeed([OLD]),
        ARCHIVE_OLD,
        filed('old', '2026-07-01', '2026-09-30', { bookId: OLD.id }),
        filed('shop', '2026-07-01', '2026-09-30', { bookId: 'shop' as BookId }),
      ],
    });
    const filing = await section('Q3 2026 is already filed');
    expect(rows(filing)).toEqual([
      ['Q3 2026', 'Covers: Shop', 'Filed on Oct 15, 2026'],
      ['Q3 2026', 'Covers: Old Studio', 'Filed on Oct 15, 2026'],
    ]);
    expect(names(filing)).toEqual([
      MARK,
      ...pair('Q3 2026', 'Shop'),
      ...pair('Q3 2026', 'Old Studio'),
    ]);
  });

  it('lists a labelled filing of the same dates, and the tile says partly filed', async () => {
    open('/reports/tax?period=2026-Q3&book=all', { seed: [q3({ taxLabel: 'HST' })] });
    const filing = await section('Ready to file Q3 2026?');
    expect(rows(filing)).toEqual([['Q3 2026', 'Filed on Oct 15, 2026']]);
    expect(names(filing)).toEqual([MARK, ...pair('Q3 2026')]);
    expect(
      await within(await report()).findByRole('button', { name: /^Q3 2026, .*Partly filed$/ }),
    ).toBeInTheDocument();
  });

  it('lists them before the period begins', async () => {
    open('/reports/tax?period=2027-Q1&book=all', {
      seed: [filed('jan', '2027-01-01', '2027-01-31')],
    });
    const filing = await section('Ready to file Q1 2027?');
    expect(rows(filing)).toEqual([['Jan 2027', 'Filed on Oct 15, 2026']]);
    expect(names(filing)).toEqual(pair('Jan 2027'));
  });

  it('lists them with a filter on, and draws no empty guard without any', async () => {
    const filtered = async (seed: ReturnType<typeof filed>[]) => {
      const app = open('/reports/tax?period=2026-Q3&book=all', { seed });
      await markButton();
      await app.user.click(await within(await report()).findByRole('button', { name: 'Filters' }));
      const panel = await screen.findByRole('dialog', { name: 'Filters' });
      await app.user.click(
        await within(panel).findByRole('checkbox', { name: 'Business Chequing' }),
      );
      await app.user.click(within(panel).getByRole('button', { name: 'Apply' }));
      await within(await report()).findByText('Clear filters to mark this period as filed.');
      return section(/Q3 2026/);
    };
    const bare = await filtered([]);
    expect(bare.querySelector('.press-guard')).toBeNull();
    cleanup();
    window.sessionStorage.clear();
    const filing = await filtered([filed('jul', '2026-07-01', '2026-07-31')]);
    expect(names(filing)).toEqual(pair('Jul 2026'));
    const words = within(filing).getByText('Clear filters to mark this period as filed.');
    const guard = filing.querySelector('.press-guard');
    expect(guard).toContainElement(within(filing).getByRole('list'));
    expect(guard).not.toContainElement(words);
  });
});
