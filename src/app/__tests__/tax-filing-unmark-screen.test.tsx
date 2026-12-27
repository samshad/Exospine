// @vitest-environment jsdom
import { setTaxEnabledStatement } from '@/db/repositories/settings-repository';
import { bookSeed } from '@/db/testing';
import { utcMillis } from '@/domain';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { itemRow } from './helpers/bin-app';
import {
  type App,
  closed,
  CONSULTING,
  filed,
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

const OWN_UNMARK = 'Unmark, Q3 2026, all business Books';
const OWN_HEADING = 'Filed on Oct 15, 2026';
const OPEN_HEADING = 'Already filed Q3 2026?';

const unmarkButton = async (heading: string | RegExp = OWN_HEADING, name = OWN_UNMARK) =>
  within(await section(heading)).getByRole<HTMLButtonElement>('button', { name });
const tile = async () => within(await report()).findByRole('button', { name: /^Q3 2026, / });
const heading = async (name: string) =>
  within(await section(name)).getByRole('heading', { level: 3 });
const watchFocus = async (name: string) => vi.spyOn(await heading(name), 'focus');
const ids = (app: App) => app.run('SELECT id FROM tax_filings ORDER BY id');

describe('unmarking a filing', () => {
  it('unmarks at once, and the section and the tile follow', async () => {
    const app = open(undefined, { seed: [q3()] });
    const button = await unmarkButton();
    await waitFor(async () => {
      expect(await tile()).toHaveAccessibleName(/, Filed$/);
    });
    await app.user.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Filing unmarked.')).toBeInTheDocument();
    await section(OPEN_HEADING);
    await waitFor(async () => {
      expect(await tile()).not.toHaveAccessibleName(/Filed$/);
    });
    expect(await ids(app)).toEqual([]);
    expect(await app.run('SELECT id FROM recently_deleted')).toHaveLength(1);
    await waitFor(async () => {
      expect(await heading(OPEN_HEADING)).toHaveFocus();
    });
  });
});

const FILINGS_READ = /FROM tax_filings/;
const UNDO_FAILED = "Couldn't undo. The tax filing is in Recently Deleted.";
const JUL = 'Unmark, Jul 2026, all business Books';
const months = () => [
  filed('jul', '2026-07-01', '2026-07-31'),
  filed('aug', '2026-08-01', '2026-08-31'),
];

const unmarkButtons = async (name: string) =>
  within(await section(name)).getAllByRole<HTMLButtonElement>('button', { name: /^Unmark, / });
const undo = () => screen.findByRole('button', { name: 'Undo' });
const guardOf = async (name: string | RegExp) =>
  (await section(name)).querySelector('.press-guard');

/** A browser takes the focus off a disabled button; jsdom does not, nor will it blur one. */
const blurDisabled = (button: HTMLButtonElement) => {
  expect(button).toBeDisabled();
  button.disabled = false;
  button.blur();
  button.disabled = true;
  expect(document.body).toHaveFocus();
};

/** Presses `button` and holds the unmark at its own read, with the focus gone as in a browser. */
const pressHeld = async (app: App, button: HTMLButtonElement) => {
  const resume = app.hold(FILINGS_READ);
  await app.user.click(button);
  blurDisabled(button);
  return resume;
};

describe('after an unmark', () => {
  it('brings the row, the state and the tile back on Undo, and moves no focus', async () => {
    const app = open(undefined, { seed: [q3({ note: 'Ref 1' })] });
    await section(OWN_HEADING);
    const [before] = await app.rows();
    await app.user.click(await unmarkButton());
    await section(OPEN_HEADING);
    const elsewhere = await tile();
    await waitFor(async () => {
      expect(await heading(OPEN_HEADING)).toHaveFocus();
    });
    // From the tile, where the toast gives the focus back to. The heading's own `focus` is
    // watched, because that hand-back would cover a move of ours.
    act(() => {
      elsewhere.focus();
    });
    const moved = await watchFocus(OPEN_HEADING);
    await app.user.click(await undo());
    await section(OWN_HEADING);
    await waitFor(async () => {
      expect(await tile()).toHaveAccessibleName(/, Filed$/);
    });
    await settle();
    expect(moved).not.toHaveBeenCalled();
    expect(elsewhere).toHaveFocus();
    expect(await app.rows()).toEqual([before]);
    expect(screen.queryByText(UNDO_FAILED)).toBeNull();
  });

  it('unmarks a row of the list and leaves the others', async () => {
    const app = open(PAGE, { seed: months() });
    await app.user.click(await unmarkButton(/Q3 2026/, JUL));
    expect(await screen.findByText('Filing unmarked.')).toBeInTheDocument();
    await waitFor(async () => {
      expect(await ids(app)).toEqual([{ id: 'aug' }]);
    });
    await waitFor(async () => {
      expect(await unmarkButtons('Already filed Q3 2026?')).toHaveLength(1);
    });
    await waitFor(async () => {
      expect(await heading(OPEN_HEADING)).toHaveFocus();
    });
  });

  it("unmarks an archived Book's filing, which is then in Recently Deleted", async () => {
    const archive = { sql: "UPDATE books SET is_archived = 1 WHERE id = 'old'", params: [] };
    const app = open(PAGE, { seed: [...bookSeed([OLD]), archive, q3({ bookId: OLD.id })] });
    await app.user.click(await unmarkButton(/Q3 2026/, 'Unmark, Q3 2026, Old Studio'));
    expect(await screen.findByText('Filing unmarked.')).toBeInTheDocument();
    await act(async () => {
      await app.router.navigate('/settings/recently-deleted');
    });
    expect(await itemRow('Q3 2026 · Old Studio')).toBeInTheDocument();
  });

  it('refuses the Undo once the same return has been marked again', async () => {
    const app = open(undefined, { seed: [q3()] });
    await app.user.click(await unmarkButton());
    await section(OPEN_HEADING);
    await app.controlled.write([filed('again', '2026-07-01', '2026-09-30')]);
    await app.user.click(await undo());
    expect(await screen.findByText(UNDO_FAILED)).toBeInTheDocument();
    expect(await ids(app)).toEqual([{ id: 'again' }]);
  });

  it('starts the press guard again, which a refresh does not', async () => {
    const app = open(PAGE, { seed: months() });
    const button = await unmarkButton(/Q3 2026/, JUL);
    const first = await guardOf(/Q3 2026/);
    await refresh();
    expect(await guardOf(/Q3 2026/)).toBe(first);
    await app.user.click(button);
    await waitFor(async () => {
      expect(await unmarkButtons(OPEN_HEADING)).toHaveLength(1);
    });
    const after = await guardOf(OPEN_HEADING);
    expect(after).not.toBe(first);
    await refresh();
    expect(await guardOf(OPEN_HEADING)).toBe(after);
  });

  it('moves no focus on a first drawing or on a change with no unmark before it', async () => {
    const app = open(undefined, { seed: [q3()] });
    await section(OWN_HEADING);
    await settle();
    expect(document.body).toHaveFocus();
    await app.controlled.write([{ sql: 'DELETE FROM tax_filings', params: [] }]);
    await refresh();
    await section(OPEN_HEADING);
    expect(document.body).toHaveFocus();
    // Back on the report, which now draws the section at once from what it has read.
    await act(async () => {
      await app.router.navigate('/overview');
    });
    await act(async () => {
      await app.router.navigate(PAGE);
    });
    await section(OPEN_HEADING);
    await settle();
    expect(await heading(OPEN_HEADING)).not.toHaveFocus();
  });
});

describe('an unmark under way', () => {
  it('disables every "Unmark", not "Edit Filing", and runs once', async () => {
    const app = open(PAGE, { seed: [q3(), ...months()] });
    const button = await unmarkButton(OWN_HEADING);
    const release = app.controlled.holdWrites();
    const writes = vi.spyOn(app.tracker(), 'write');
    await app.user.click(button);
    await app.user.click(button);
    await app.user.click(await unmarkButton(OWN_HEADING, JUL));
    await settle();
    expect(writes).toHaveBeenCalledTimes(1);
    const all = await unmarkButtons(OWN_HEADING);
    expect(all).toHaveLength(3);
    for (const each of all) expect(each).toBeDisabled();
    for (const edit of within(await section(OWN_HEADING)).getAllByRole('button', {
      name: /^Edit Filing, /,
    })) {
      expect(edit).toBeEnabled();
    }
    release();
    expect(await screen.findByText('Filing unmarked.')).toBeInTheDocument();
    expect(await ids(app)).toEqual([{ id: 'aug' }, { id: 'jul' }]);
  });

  it('leaves the focus in an edit dialog opened meanwhile', async () => {
    const app = open(PAGE, { seed: months() });
    const resume = await pressHeld(app, await unmarkButton(/Q3 2026/, JUL));
    // Taken before the dialog, which hides the section from a search by role.
    const moved = await watchFocus(OPEN_HEADING);
    await app.user.click(
      await unmarkButton(/Q3 2026/, 'Edit Filing, Aug 2026, all business Books'),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Edit Filing (Aug 2026)' });
    const date = within(dialog).getByLabelText('Pick a date');
    act(() => {
      date.focus();
    });
    const blurred = vi.fn();
    date.addEventListener('blur', blurred);
    await resume();
    expect(await screen.findByText('Filing unmarked.')).toBeInTheDocument();
    await settle();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(moved).not.toHaveBeenCalled();
    expect(blurred).not.toHaveBeenCalled();
    expect(date).toHaveFocus();
    await press(app, 'Cancel');
    await closed();
  });
});

describe('an unmark that does not go through', () => {
  it('says why, keeps the filing and gives the button the focus back', async () => {
    const app = open(undefined, { seed: [q3()] });
    const button = await unmarkButton();
    const resume = await pressHeld(app, button);
    app.controlled.stop();
    await resume();
    expect(await screen.findByText(/^Could not unmark filing: \S/)).toBeInTheDocument();
    await section(OWN_HEADING);
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
    expect(await ids(app)).toEqual([{ id: 'q3' }]);
  });

  it('gives the focus to the heading when the button has gone meanwhile', async () => {
    const app = open(PAGE, { seed: months() });
    const button = await unmarkButton(/Q3 2026/, JUL);
    const resume = await pressHeld(app, button);
    app.controlled.control.holdReads = null;
    await app.controlled.write([
      {
        sql: "UPDATE tax_filings SET period_start = ?, period_end = ? WHERE id = 'jul'",
        params: ['2026-05-01', '2026-05-31'],
      },
    ]);
    await refresh();
    expect(button).not.toBeInTheDocument();
    app.controlled.stop();
    await resume();
    expect(await screen.findByText(/^Could not unmark filing: /)).toBeInTheDocument();
    await waitFor(async () => {
      expect(await heading(OPEN_HEADING)).toHaveFocus();
    });
  });

  it('stays quiet while the change is kept, and keeps the filing until it is saved', async () => {
    const app = open(undefined, { seed: [q3()] });
    const button = await unmarkButton();
    await app.run(`CREATE TRIGGER no_unmark BEFORE DELETE ON tax_filings
      BEGIN SELECT RAISE(ABORT, 'storage full'); END`);
    const resume = await pressHeld(app, button);
    await resume();
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeInTheDocument();
    await settle();
    expect(screen.queryByText(/^Could not unmark filing/)).toBeNull();
    expect(screen.queryByText('Filing unmarked.')).toBeNull();
    await section(OWN_HEADING);
    expect(button).toHaveFocus();
    await app.run('DROP TRIGGER no_unmark');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });
    await section(OPEN_HEADING);
    expect(await ids(app)).toEqual([]);
    expect(screen.queryByText('Filing unmarked.')).toBeNull();
  });

  it('stays quiet for a filing already gone, and focuses the heading', async () => {
    const app = open(undefined, { seed: [q3()] });
    const button = await unmarkButton();
    await app.controlled.write([{ sql: 'DELETE FROM tax_filings', params: [] }]);
    await app.user.click(button);
    await waitFor(async () => {
      expect(await heading(OPEN_HEADING)).toHaveFocus();
    });
    await settle();
    expect(screen.queryByText('Filing unmarked.')).toBeNull();
    expect(screen.queryByText(/^Could not unmark filing/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(await app.run('SELECT id FROM recently_deleted')).toEqual([]);
  });
});

describe('Tax turned off and on', () => {
  it('shows the same tile, section, note and list again', async () => {
    const app = open(PAGE, {
      seed: [...bookSeed([CONSULTING]), q3({ note: 'Ref 1' }), ...months()],
    });
    const shown = async () => ({
      tile: (await tile()).getAttribute('aria-label') ?? (await tile()).textContent,
      section: (await section(OWN_HEADING)).textContent,
    });
    await waitFor(async () => {
      expect((await shown()).tile).toMatch(/Filed$/);
    });
    const before = await shown();
    expect(before.section).toContain('Ref 1');
    expect(before.section).toContain('Jul 2026');
    const rows = await app.rows();
    await app.controlled.write([setTaxEnabledStatement(false, utcMillis(2))]);
    await refresh();
    await act(async () => {
      await app.router.navigate(PAGE);
    });
    await app.user.click(await screen.findByRole('button', { name: 'Turn on Tax' }));
    await waitFor(async () => {
      expect(await shown()).toEqual(before);
    });
    expect(await app.rows()).toEqual(rows);
  });
});
