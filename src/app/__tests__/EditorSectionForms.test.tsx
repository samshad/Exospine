import type { StartupResult, Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import { DEFAULT_ACCOUNT_ID, type Entry, type MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

// A test-only section on both forms, owning `seriesId` (no foreign key; no section owns it through M3.3c).
interface LinkSlice {
  link: string;
}
interface LinkViewProps {
  slice: LinkSlice;
  errors: Readonly<Record<string, string>>;
  setSlice: (slice: LinkSlice) => void;
}

function LinkView({ slice, errors, setSlice }: LinkViewProps) {
  return (
    <div>
      <label htmlFor="test-link">Test link</label>
      <input
        id="test-link"
        value={slice.link}
        onChange={(event) => {
          setSlice({ link: event.target.value });
        }}
      />
      {errors.link !== undefined && <p>{errors.link}</p>}
    </div>
  );
}

// The id each `start` was given, newest last: null is `start(null)`.
const starts: (string | null)[] = [];

const linkSection = {
  id: 'test-link',
  forms: 'both',
  slot: 'details',
  row: 12,
  place: 0,
  fields: ['seriesId'],
  focusTarget: '#test-link',
  start: (stored: Pick<Entry, 'seriesId' | 'id'> | null): LinkSlice => {
    starts.push(stored?.id ?? null);
    return { link: stored?.seriesId ?? '' };
  },
  dirty: (slice: LinkSlice, initial: LinkSlice) => slice.link !== initial.link,
  validate: (slice: LinkSlice): Record<string, string> =>
    slice.link === 'bad' ? { link: 'Test link is not valid' } : {},
  patch: (slice: LinkSlice) => ({ seriesId: slice.link === '' ? null : slice.link }),
  // Follows the title, in both forms (the core `change` runs it).
  react: (
    slice: LinkSlice,
    before: { core: { title: string } },
    after: { core: { title: string } },
  ): LinkSlice =>
    before.core.title === after.core.title ? slice : { link: `follows ${after.core.title}` },
  next: (): LinkSlice => ({ link: '' }),
  View: LinkView,
};

vi.mock('@/features/entries/hooks/sections/registry', async (importOriginal) => {
  const original = await importOriginal<{ EDITOR_SECTIONS: readonly object[] }>();
  return {
    get EDITOR_SECTIONS() {
      return [...original.EDITOR_SECTIONS, linkSection];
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

const CHEQUING = testAccount();
const BASE = [...ONBOARDED, accountStatement(CHEQUING)];
type Row = Record<string, string | number | null>;

function open(path: string, entries: readonly Entry[] = [], seed: readonly Statement[] = BASE) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...seed, ...entrySeed(entries)]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const rendered = renderApp({ path, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = () =>
    opened[0]?.client.query<Row>(
      'SELECT id, series_id, amount, title, note, kind FROM entries ORDER BY id',
    ) ?? Promise.resolve([]);
  return { ...rendered, user, rows };
}

type User = ReturnType<typeof userEvent.setup>;

async function setLink(user: User, dialog: HTMLElement, value: string) {
  const link = within(dialog).getByLabelText('Test link');
  await user.clear(link);
  await user.type(link, value);
}

async function openNew() {
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Test link');
  return dialog;
}

async function fillEntry(user: User, dialog: HTMLElement, amount: string) {
  await user.type(within(dialog).getByLabelText('Amount'), amount);
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
}

const LUNCH = testEntry({ title: 'Lunch', seriesId: 'g1' });
const PAIR = testTransfer('tg', DEFAULT_ACCOUNT_ID, CHEQUING.id, {
  title: 'Float',
  amount: 1250 as MinorUnits,
  seriesId: 'g1',
});

describe('Sections in the save flow: patch and fields', () => {
  it('an Entry edit writes the section field typed after the lookups loaded, and nothing it does not own', async () => {
    const { user, rows } = open('/entries/entry-1', [LUNCH]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    // The section shows only once the lookups have loaded, so this Save is pressed after load.
    const link = await within(dialog).findByLabelText('Test link');
    expect(link).toHaveValue('g1');
    await setLink(user, dialog, 'g2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toMatchObject([{ id: 'entry-1', series_id: 'g2', title: 'Lunch' }]);
    });
  });

  it("a both-forms section's patch reaches both Transfer halves", async () => {
    const { user, rows } = open('/entries/tg-out', PAIR);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    const link = await within(dialog).findByLabelText('Test link');
    expect(link).toHaveValue('g1');
    await setLink(user, dialog, 'both');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toMatchObject([
        { id: 'tg-in', series_id: 'both', title: 'Float', amount: 1250 },
        { id: 'tg-out', series_id: 'both', title: 'Float', amount: 1250 },
      ]);
    });
  });

  it('a new Entry is written with the section field', async () => {
    const { user, rows } = open('/entries/new');
    const dialog = await openNew();
    await fillEntry(user, dialog, '5');
    await setLink(user, dialog, 'fresh');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toMatchObject([{ series_id: 'fresh', amount: 500 }]);
    });
  });
});

describe('Sections in the save flow: errors', () => {
  it('a section error refuses Save and takes focus', async () => {
    const { user, rows } = open('/entries/new');
    const dialog = await openNew();
    await fillEntry(user, dialog, '5');
    await setLink(user, dialog, 'bad');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Test link is not valid')).toBeVisible();
    expect(within(dialog).getByLabelText('Test link')).toHaveFocus();
    expect(await rows()).toEqual([]);
    // Typing in the section clears its error and Save then writes.
    await setLink(user, dialog, 'bad!');
    expect(within(dialog).queryByText('Test link is not valid')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toMatchObject([{ series_id: 'bad!' }]);
    });
  });

  it('a core error on a lower row takes focus ahead of a section error', async () => {
    const { user, rows } = open('/entries/new');
    const dialog = await openNew();
    await setLink(user, dialog, 'bad');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    // Amount (row 3) comes before the section (row 12); both errors show.
    expect(await within(dialog).findByText('Test link is not valid')).toBeVisible();
    expect(within(dialog).getByLabelText('Amount')).toHaveFocus();
    expect(await rows()).toEqual([]);
  });

  it('a section error on a Transfer refuses Save and takes focus', async () => {
    const { user, rows } = open('/entries/tg-out', PAIR);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Test link');
    await setLink(user, dialog, 'bad');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Test link is not valid')).toBeVisible();
    expect(within(dialog).getByLabelText('Test link')).toHaveFocus();
    expect(await rows()).toMatchObject([{ series_id: 'g1' }, { series_id: 'g1' }]);
  });
});

describe('Sections in the editor frame: edits', () => {
  it('typing in a section keeps its focus and every character', async () => {
    const { user } = open('/entries/new');
    const dialog = await openNew();
    const link = within(dialog).getByLabelText('Test link');
    await user.type(link, 'abcde');
    expect(within(dialog).getByLabelText('Test link')).toHaveValue('abcde');
    expect(within(dialog).getByLabelText('Test link')).toHaveFocus();
    // The same input element stays: the section View was not remounted.
    expect(within(dialog).getByLabelText('Test link')).toBe(link);
  });

  it('a section edit asks Discard changes?', async () => {
    const { user } = open('/entries/entry-1', [LUNCH]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Test link');
    await setLink(user, dialog, 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
  });

  it('an untouched section does not ask Discard changes?', async () => {
    const { user } = open('/entries/entry-1', [LUNCH]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Test link');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('a section edit on a Transfer asks Discard changes?', async () => {
    const { user } = open('/entries/tg-out', PAIR);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Test link');
    await setLink(user, dialog, 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
  });

  it('a core change lets the section follow, in the Entry form', async () => {
    const { user } = open('/entries/new');
    const dialog = await openNew();
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'ab');
    expect(within(dialog).getByLabelText('Test link')).toHaveValue('follows ab');
  });

  it('a core change lets the section follow, in the Transfer form', async () => {
    const { user } = open('/entries/tg-out', PAIR);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Test link');
    await user.type(within(dialog).getByLabelText('Title (optional)'), '!');
    expect(within(dialog).getByLabelText('Test link')).toHaveValue('follows Float!');
  });
});

describe('Sections after Save & add another and Duplicate', () => {
  it('Save & add another starts the section fresh', async () => {
    const { user, rows } = open('/entries/new');
    const dialog = await openNew();
    await fillEntry(user, dialog, '5');
    await setLink(user, dialog, 'one');
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(within(dialog).getByLabelText('Test link')).toHaveValue('');
    // The fresh section is not an edit: Cancel closes without asking.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await rows()).toMatchObject([{ series_id: 'one' }]);
  });

  it('the next Entry after Save & add another is written without the earlier section value', async () => {
    const { user, rows } = open('/entries/new');
    const dialog = await openNew();
    await fillEntry(user, dialog, '5');
    await setLink(user, dialog, 'one');
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    await fillEntry(user, dialog, '6');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const links = (await rows()).map((row) => row.series_id);
      expect(links.sort()).toEqual([null, 'one']);
    });
  });

  it('a Duplicate starts the section from the copy', async () => {
    const { user } = open('/entries/entry-1', [LUNCH]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Test link');
    await setLink(user, dialog, 'edited');
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Discard changes?' })).getByRole('button', {
        name: 'Discard and duplicate',
      }),
    );
    const copy = await screen.findByRole('dialog', { name: 'New entry' });
    // A copy drops the link, so the section starts from the copy: no link, and no edit to discard.
    expect(within(copy).getByLabelText('Test link')).toHaveValue('');
    await user.click(within(copy).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('a Transfer Duplicate starts the section from the copy', async () => {
    const { user } = open('/entries/tg-out', PAIR);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Test link');
    await setLink(user, dialog, 'edited');
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Discard changes?' })).getByRole('button', {
        name: 'Discard and duplicate',
      }),
    );
    const copy = await screen.findByRole('dialog', { name: 'New entry' });
    const field = await within(copy).findByLabelText('Test link');
    // The copy drops the link, so the slice is empty and not the edited value; the section was
    // started from the copy (an Entry with an id), not from `start(null)` after the edit.
    expect(field).toHaveValue('');
    expect(field).not.toHaveValue('edited');
    expect(starts[starts.length - 1]).not.toBeNull();
    await user.click(within(copy).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
