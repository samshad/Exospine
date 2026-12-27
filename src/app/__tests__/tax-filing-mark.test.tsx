// @vitest-environment jsdom
import { bookSeed } from '@/db/testing';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pressAt } from '@/test/press-at';

import { useBookScopeStore } from '../state/book-scope-store';
import { pressBeside } from './helpers/press-beside';
import { ONBOARDED } from './helpers/render-app';
import { SHOP, TAX_ON } from './helpers/tax-entry-seed';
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
  refresh,
  report,
  section,
  settle,
} from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const FILINGS_READ = /FROM tax_filings/;
const PERIOD_READ = /COUNT\(\*\) AS entry_count/;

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

const dialog = () => screen.findByRole('dialog', { name: MARK });
const openDialog = async (app: App, name = MARK) => {
  await app.user.click(await markButton(name));
  return screen.findByRole('dialog', { name });
};
const dateInput = async () =>
  within(await screen.findByRole('dialog')).getByLabelText('Pick a date');
const noteBox = async () =>
  within(await screen.findByRole('dialog')).getByLabelText(
    'Confirmation number or note (optional)',
  );
const typeDate = async (value: string) => {
  fireEvent.change(await dateInput(), { target: { value } });
};
/** The element around the Mark button, which carries its press guard. */
const guard = async (name = MARK) => (await markButton(name)).parentElement;
const passMidnight = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(2 * 60_000);
  });
/** The report while a dialog is over it, which hides it from the roles. */
const behind = () => screen.findByRole('region', { name: 'Tax Report', hidden: true });
const headings = async () =>
  within(await behind())
    .queryAllByRole('heading', { level: 3, hidden: true })
    .map((node) => node.textContent)
    .filter((text) => /Filed on|already filed|Already filed/.test(text));

describe('the filing section', () => {
  it('stands under the empty text of an empty period', async () => {
    open('/reports/tax?period=2026-Q1&book=all');
    const filing = await section('Already filed Q1 2026?');
    const empty = within(await report()).getByText(/No paid entries/);
    expect(empty.compareDocumentPosition(filing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      within(filing).getByText('After you send your return, record the date here.'),
    ).toBeInTheDocument();
    expect(within(filing).getByRole('button', { name: 'Mark Q1 2026 as Filed' })).toBeEnabled();
  });

  it('is not there with no business Book', async () => {
    const app = open('/reports/tax?period=2026-Q3&book=all', {
      only: [...ONBOARDED, TAX_ON],
    });
    await report();
    await settle();
    expect(await headings()).toEqual([]);
    expect(within(await report()).queryByRole('button', { name: MARK })).toBeNull();
    expect(app.router.state.location.pathname).toBe('/reports/tax');
  });

  it('is there, and files, with only an archived business Book', async () => {
    const app = open(PAGE, {
      seed: [{ sql: "UPDATE books SET is_archived = 1 WHERE kind = 'business'", params: [] }],
    });
    await openDialog(app);
    await press(app, 'Mark Filed');
    await closed();
    await section('Filed on Dec 12, 2026');
  });

  it('is not there while the filings are read, nor when they fail', async () => {
    const app = open(PAGE, { fail: FILINGS_READ });
    await within(await report()).findByText('Could not load the Tax report for this period.');
    expect(await headings()).toEqual([]);
    expect(within(await report()).queryByRole('button', { name: MARK })).toBeNull();
    cleanup();
    app.controlled.control.failReads = null;
    const held = open(PAGE);
    const resume = held.hold(FILINGS_READ);
    await report();
    await settle();
    expect(await headings()).toEqual([]);
    expect(within(await report()).queryByRole('button', { name: MARK })).toBeNull();
    await resume();
    await section('Already filed Q3 2026?');
  });

  it('counts the filters of the panel', async () => {
    const app = open(PAGE);
    await markButton();
    await app.user.click(await within(await report()).findByRole('button', { name: 'Filters' }));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    await app.user.click(await within(panel).findByRole('checkbox', { name: 'Business Chequing' }));
    await app.user.click(within(panel).getByRole('button', { name: 'Apply' }));
    expect(
      await within(await report()).findByText('Clear filters to mark this period as filed.'),
    ).toBeInTheDocument();
    expect(within(await report()).queryByRole('button', { name: MARK })).toBeNull();
  });

  it('asks for a business Book with Home in view', async () => {
    open('/reports/tax?period=2026-Q3&book=home');
    expect(
      await within(await report()).findByText(
        'Choose a business Book to mark this period as filed.',
      ),
    ).toBeInTheDocument();
    expect(within(await report()).queryByRole('button', { name: MARK })).toBeNull();
  });

  it('shows a filed period with its date and note, and no Mark button', async () => {
    open(PAGE, { seed: [q3({ note: 'Ref 123' })] });
    const filing = await section('Filed on Oct 15, 2026');
    expect(within(filing).getByText('You recorded this return as filed.')).toBeInTheDocument();
    expect(within(filing).getByText('Ref 123')).toBeInTheDocument();
    expect(
      within(filing)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'Record payment, Q3 2026, all business Books',
      'Edit Filing, Q3 2026, all business Books',
      'Unmark, Q3 2026, all business Books',
    ]);
  });

  it('gets its button at midnight of the first day', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:59:00-04:00'));
    open('/reports/tax?period=2027-Q1&book=all');
    const filing = await section('Already filed Q1 2027?');
    expect(
      within(filing).getByText('You can mark this period as filed once it begins.'),
    ).toBeInTheDocument();
    expect(within(filing).queryByRole('button')).toBeNull();
    await passMidnight();
    await markButton('Mark Q1 2027 as Filed');
  });

  it('starts the press guard again only for another period, pick or filing', async () => {
    // With one business Book, `all` and `shop` are the same pick.
    const app = open(PAGE, { seed: bookSeed([CONSULTING]) });
    const go = async (search: string) => {
      await act(async () => {
        await app.router.navigate(`/reports/tax?${search}`);
      });
      await settle();
    };
    await markButton();
    // Both other addresses are read first, so each way there keeps the section on screen.
    await go('period=2026-Q2&book=all');
    await go('period=2026-Q3&book=shop');
    await go('period=2026-Q3&book=all');
    const first = await guard();
    expect(first).toHaveClass('press-guard');
    await refresh();
    expect(await guard()).toBe(first);
    await go('period=2026-Q2&book=all');
    const otherPeriod = await guard('Mark Q2 2026 as Filed');
    expect(otherPeriod).not.toBe(first);
    await go('period=2026-Q3&book=all');
    const back = await guard();
    await go('period=2026-Q3&book=shop');
    const otherPick = await guard();
    expect(otherPick).not.toBe(back);
    await app.controlled.write([filed('jul', '2026-07-01', '2026-07-31')]);
    await refresh();
    expect(await guard()).not.toBe(otherPick);
  });

  it('keeps one heading element from before the dialog to after the save', async () => {
    const app = open();
    const before = within(await section('Already filed Q3 2026?')).getByRole('heading', {
      level: 3,
    });
    await openDialog(app);
    await press(app, 'Mark Filed');
    await closed();
    const filing = await section('Filed on Dec 12, 2026');
    expect(within(filing).getByRole('heading', { level: 3 })).toBe(before);
  });
});

describe('marking a period as filed', () => {
  it('opens with today and no note, saves, and keeps the period, the address and the tile', async () => {
    const app = open();
    const button = await markButton();
    const before = app.router.state.location.search;
    await app.user.click(button);
    const shown = await dialog();
    expect(within(shown).getByText('Jul 1, 2026 – Sep 30, 2026')).toBeInTheDocument();
    expect(within(shown).queryByText(/^Covers:/)).toBeNull();
    expect(await dateInput()).toHaveValue('2026-12-12');
    expect(await noteBox()).toHaveValue('');
    await press(app, 'Mark Filed');
    await closed();
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    const filing = await section('Filed on Dec 12, 2026');
    await waitFor(() => {
      expect(within(filing).getByRole('heading', { level: 3 })).toHaveFocus();
    });
    await waitFor(async () => {
      expect(
        within(await report()).getByRole('button', { name: /^Q3 2026, .*Filed$/ }),
      ).toHaveAttribute('aria-pressed', 'true');
    });
    expect(
      within(await report())
        .getAllByRole('status')
        .find((node) => node.classList.contains('sr-only')),
    ).toHaveTextContent('Q3 2026, Filed');
    expect(app.router.state.location.search).toBe(before);
    expect(await app.rows()).toEqual([
      {
        period_start: '2026-07-01',
        period_end: '2026-09-30',
        filed_on: '2026-12-12',
        book_id: null,
        note: null,
      },
    ]);
  });

  it('files a quarter that has begun and not ended, with the dates of the whole quarter', async () => {
    const app = open('/reports/tax?period=2026-Q4&book=all');
    const shown = await openDialog(app, 'Mark Q4 2026 as Filed');
    expect(within(shown).getByText('Oct 1, 2026 – Dec 31, 2026')).toBeInTheDocument();
    await press(app, 'Mark Filed');
    await closed();
    await section('Filed on Dec 12, 2026');
    expect(await app.rows()).toEqual([
      {
        period_start: '2026-10-01',
        period_end: '2026-12-31',
        filed_on: '2026-12-12',
        book_id: null,
        note: null,
      },
    ]);
  });

  it.each(['2026-06-30', '2026-12-13'])('refuses the filing date %s', async (value) => {
    const app = open();
    await openDialog(app);
    await typeDate(value);
    await press(app, 'Mark Filed');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pick a date from Jul 1, 2026 to today.',
    );
    expect(await dateInput()).toHaveFocus();
    expect(await app.rows()).toEqual([]);
    await typeDate('2026-10-01');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('covers the Book on the report, and files the shop and then consulting', async () => {
    const app = open('/reports/tax?period=2026-Q3&book=shop', { seed: bookSeed([CONSULTING]) });
    const first = await openDialog(app);
    expect(within(first).getByText('Covers: Shop')).toBeInTheDocument();
    await press(app, 'Mark Filed');
    await closed();
    await act(async () => {
      await app.router.navigate('/reports/tax?period=2026-Q3&book=consulting');
    });
    const second = await openDialog(app);
    expect(within(second).getByText('Covers: Consulting')).toBeInTheDocument();
    await press(app, 'Mark Filed');
    await closed();
    await section(/^Filed on/);
    expect((await app.rows()).map((row) => (row as { book_id: string }).book_id)).toEqual([
      SHOP.id,
      CONSULTING.id,
    ]);
  });

  it('says all business Books, counting an archived one', async () => {
    // `bookSeed` stores every Book as active.
    const archive = { sql: "UPDATE books SET is_archived = 1 WHERE id = 'old'", params: [] };
    const app = open(PAGE, { seed: [...bookSeed([OLD]), archive] });
    const shown = await openDialog(app);
    expect(within(shown).getByText('Covers: all business Books')).toBeInTheDocument();
  });

  it('keeps its dates when midnight passes, while the next period gets its button', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:59:00-04:00'));
    const app = open();
    await openDialog(app);
    await act(async () => {
      await app.router.navigate('/reports/tax?period=2027-Q1&book=all');
    });
    await passMidnight();
    await within(await behind()).findByRole('button', {
      name: 'Mark Q1 2027 as Filed',
      hidden: true,
    });
    expect(await dialog()).toBeInTheDocument();
    expect(await dateInput()).toHaveValue('2026-12-31');
    await typeDate('2027-01-01');
    await press(app, 'Mark Filed');
    expect(await screen.findByRole('alert')).toHaveTextContent('to today.');
    await press(app, 'Cancel');
    await closed();
    await markButton('Mark Q1 2027 as Filed');
  });

  it('keeps the typed note while the report loads again and when the list changes', async () => {
    const app = open();
    await openDialog(app);
    await app.user.type(await noteBox(), 'Ref 9');
    const resume = app.hold(PERIOD_READ);
    await act(async () => {
      await app.router.navigate('/reports/tax?period=2026-Q2&book=all');
    });
    await settle();
    expect(await headings()).toEqual([]);
    expect(await noteBox()).toHaveValue('Ref 9');
    await resume();
    await app.controlled.write([filed('jul', '2026-07-01', '2026-07-31')]);
    await refresh();
    await within(await behind()).findByRole('button', {
      name: /^Q3 2026, .*Partly filed$/,
      hidden: true,
    });
    expect(await noteBox()).toHaveValue('Ref 9');
    expect(await dialog()).toBeInTheDocument();
  });

  it('keeps the dialog and the note when the report fails to load', async () => {
    const app = open();
    await openDialog(app);
    await app.user.type(await noteBox(), 'Ref 9');
    app.controlled.control.failReads = PERIOD_READ;
    await act(async () => {
      await app.router.navigate('/reports/tax?period=2026-Q2&book=all');
    });
    await within(await behind()).findByText('Could not load the Tax report for this period.');
    expect(await headings()).toEqual([]);
    expect(await noteBox()).toHaveValue('Ref 9');
  });

  it('keeps the dialog and the note when the last business Book goes', async () => {
    const app = open(PAGE, { only: [...ONBOARDED, TAX_ON, ...bookSeed([SHOP])] });
    await openDialog(app);
    await app.user.type(await noteBox(), 'Ref 9');
    await app.controlled.write([{ sql: 'DELETE FROM books WHERE id = ?', params: [SHOP.id] }]);
    await refresh();
    expect(await headings()).toEqual([]);
    expect(await noteBox()).toHaveValue('Ref 9');
  });

  it('keeps the Book of the opening when the pick changes behind the dialog', async () => {
    const app = open('/reports/tax?period=2026-Q3&book=shop', { seed: bookSeed([CONSULTING]) });
    await openDialog(app);
    await act(async () => {
      await app.router.navigate('/reports/tax?period=2026-Q3&book=consulting');
    });
    // Consulting has no entries, so this text shows that the report has changed.
    await within(await behind()).findByText(/No paid entries/);
    expect(within(await dialog()).getByText('Covers: Shop')).toBeInTheDocument();
    await press(app, 'Mark Filed');
    await closed();
    expect(await app.rows()).toEqual([expect.objectContaining({ book_id: SHOP.id })]);
  });

  it('shows the toast of a failed save and keeps the date and the note', async () => {
    const app = open();
    await openDialog(app);
    await typeDate('2026-10-01');
    await app.user.type(await noteBox(), 'Ref 9');
    app.controlled.stop();
    await press(app, 'Mark Filed');
    expect(await screen.findByText(/^Could not save filing: /)).toBeInTheDocument();
    expect(await dateInput()).toHaveValue('2026-10-01');
    expect(await noteBox()).toHaveValue('Ref 9');
  });

  it('stays quiet for a save that is kept, and a new press gives one filing', async () => {
    const app = open();
    await openDialog(app);
    await app.user.type(await noteBox(), ' Ref 7 ');
    await app.run(`CREATE TRIGGER no_filing BEFORE INSERT ON tax_filings
      BEGIN SELECT RAISE(ABORT, 'storage full'); END`);
    await press(app, 'Mark Filed');
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeInTheDocument();
    await settle();
    expect(screen.queryByText(/^Could not save filing/)).toBeNull();
    expect(await dialog()).toBeInTheDocument();
    await app.run('DROP TRIGGER no_filing');
    await press(app, 'Mark Filed');
    await closed();
    await section(/^Filed on/);
    expect(await app.rows()).toEqual([expect.objectContaining({ note: 'Ref 7' })]);
  });

  it('gives one filing and one toast for a double press', async () => {
    const app = open();
    await openDialog(app);
    const release = app.controlled.holdWrites();
    const confirm = within(await dialog()).getByRole('button', { name: 'Mark Filed' });
    await app.user.dblClick(confirm);
    expect(confirm).toBeDisabled();
    release();
    await closed();
    await section(/^Filed on/);
    expect(screen.getAllByText('Saved.')).toHaveLength(1);
    expect(await app.rows()).toHaveLength(1);
  });

  it('says the same return was marked meanwhile, and the next press takes it away', async () => {
    const app = open();
    await openDialog(app);
    await app.controlled.write([q3()]);
    await press(app, 'Mark Filed');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This period is already marked as filed.',
    );
    expect(await app.rows()).toHaveLength(1);
    await typeDate('2026-06-01');
    await press(app, 'Mark Filed');
    expect(await screen.findByRole('alert')).toHaveTextContent('Pick a date from');
  });

  it.each([
    ['DELETE FROM books WHERE id = ?', 'Could not save filing: its book was deleted.'],
    [
      'UPDATE books SET is_archived = 1 WHERE id = ?',
      'Could not save filing: its book is archived.',
    ],
  ])('keeps the dialog for a Book that changed meanwhile (%s)', async (sql, words) => {
    const app = open('/reports/tax?period=2026-Q3&book=consulting', {
      seed: bookSeed([CONSULTING]),
    });
    await openDialog(app);
    await app.controlled.write([{ sql, params: [CONSULTING.id] }]);
    await press(app, 'Mark Filed');
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(await dialog()).toBeInTheDocument();
    expect(await app.rows()).toEqual([]);
  });

  it('puts the focus back on the submit button after a refused save', async () => {
    const app = open('/reports/tax?period=2026-Q3&book=consulting', {
      seed: bookSeed([CONSULTING]),
    });
    await openDialog(app);
    await app.controlled.write([
      { sql: 'DELETE FROM books WHERE id = ?', params: [CONSULTING.id] },
    ]);
    // The save reads the filings before it refuses, so holding that read holds the save.
    const resume = app.hold(FILINGS_READ);
    const confirm = within(await dialog()).getByRole<HTMLButtonElement>('button', {
      name: 'Mark Filed',
    });
    await app.user.click(confirm);
    expect(confirm).toBeDisabled();
    // A browser takes the focus off a disabled button; jsdom does not, nor will it blur one.
    confirm.disabled = false;
    confirm.blur();
    confirm.disabled = true;
    expect(document.body).toHaveFocus();
    await resume();
    expect(await screen.findByText('Could not save filing: its book was deleted.')).toBeVisible();
    await waitFor(() => {
      expect(confirm).toHaveFocus();
    });
  });

  it('refuses an archived Book itself, before the save reads anything', async () => {
    const app = open('/reports/tax?period=2026-Q3&book=consulting', {
      seed: bookSeed([CONSULTING]),
    });
    await openDialog(app);
    await app.controlled.write([
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: [CONSULTING.id] },
    ]);
    await refresh();
    // A save that got as far as its own read would now fail with the disk's words instead.
    app.controlled.control.failReads = FILINGS_READ;
    await press(app, 'Mark Filed');
    expect(
      await screen.findByText('Could not save filing: its book is archived.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/disk read failed/)).toBeNull();
    expect(await dialog()).toBeInTheDocument();
  });

  it('gives focus back to the button after Cancel and Escape, else to the heading', async () => {
    const app = open();
    await openDialog(app);
    await press(app, 'Cancel');
    await closed();
    await waitFor(async () => {
      expect(await markButton()).toHaveFocus();
    });
    await openDialog(app);
    await app.user.keyboard('{Escape}');
    await closed();
    await waitFor(async () => {
      expect(await markButton()).toHaveFocus();
    });
    await openDialog(app);
    await app.controlled.write([q3()]);
    await press(app, 'Mark Filed');
    await within(await behind()).findByRole('heading', {
      name: 'Filed on Oct 15, 2026',
      hidden: true,
    });
    await press(app, 'Cancel');
    await closed();
    await waitFor(async () => {
      expect(
        within(await section('Filed on Oct 15, 2026')).getByRole('heading', { level: 3 }),
      ).toHaveFocus();
    });
  });

  it('answers no second press on the spot of "Mark Filed", with the focus on the heading', async () => {
    const app = open();
    const leave = [
      () => press(app, 'Cancel'),
      () => app.user.keyboard('{Escape}'),
      () => press(app, 'Close'),
    ];
    for (const close of leave) {
      await openDialog(app);
      await close();
      await closed();
      await waitFor(async () => {
        expect(await markButton()).toHaveFocus();
      });
    }
    const shown = await openDialog(app);
    pressAt(within(shown).getByRole('button', { name: 'Mark Filed' }), 100, 100);
    await closed();
    const filing = await section(/^Filed on/);
    const heading = within(filing).getByRole('heading', { level: 3, name: /^Filed on/ });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
    const edit = within(filing).getByRole('button', { name: /^Edit Filing/ });
    pressAt(edit, 100, 100);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(heading).toHaveFocus();
    pressAt(edit, 125, 100);
    expect(await screen.findByRole('dialog', { name: /^Edit Filing/ })).toBeInTheDocument();
  });

  it('has the press guard and stays open on a press beside it', async () => {
    const app = open();
    const shown = await openDialog(app);
    expect(shown).toHaveClass('*:press-guard');
    await pressBeside(app.user);
    await settle();
    expect(await dialog()).toBeInTheDocument();
  });
});
