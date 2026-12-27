import type { Statement } from '@/db';
import type * as SettingsRepository from '@/db/repositories/settings-repository';
import { categorySeed, entrySeed, testCategory } from '@/db/testing';
import type { CategoryId, CivilDate, Entry, TaxFiling } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { openFiled } from './helpers/filed-app';
import { pressBeside } from './helpers/press-beside';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';
import { BUSINESS_SEED, sale, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
/** What every read of the Tax setting waits for first; null reads at once. */
const taxRead = vi.hoisted(() => ({ before: null as (() => Promise<void>) | null }));
vi.mock('@/db/repositories/settings-repository', async (original) => {
  const real = await original<typeof SettingsRepository>();
  return {
    ...real,
    getTaxEnabled: async (...args: Parameters<typeof real.getTaxEnabled>) => {
      await taxRead.before?.();
      return real.getTaxEnabled(...args);
    },
  };
});
beforeEach(startClock);
afterEach(() => {
  taxRead.before = null;
  vi.useRealTimers();
});

const cat = (text: string) => text as CategoryId;
const CATEGORIES = categorySeed([
  testCategory({ id: cat('x-work'), name: 'Zed Work', kind: 'income', sortOrder: 20 }),
  testCategory({ id: cat('x-job'), name: 'Zed Job', kind: 'income', parentId: cat('x-work') }),
  testCategory({ id: cat('x-solo'), name: 'Zed Solo', kind: 'income', sortOrder: 21 }),
  testCategory({ id: cat('x-cost'), name: 'Zed Cost', kind: 'expense', sortOrder: 22 }),
]);

const work = (id: string, over: Partial<Entry> = {}) =>
  sale(id, { categoryId: cat('x-work'), ...over });
const solo = (id: string, over: Partial<Entry> = {}) =>
  sale(id, { categoryId: cat('x-solo'), ...over });
const on = (date: string) => ({ occurredOn: date as CivilDate });
const period = (id: string, from: string, to: string) =>
  taxFiling(id, { periodStart: from, periodEnd: to } as Partial<TaxFiling>);

const seedOf = (entries: readonly Entry[], ...filings: readonly Statement[]) =>
  taxSeed(...CATEGORIES, ...entrySeed(entries), ...filings);

const Q3 = 'in a period you already filed: Q3 2026. Switching would change that return.';
const UNMARK = 'Make a new category for new entries, or unmark that filing first.';
const ONE_ENTRY = `1 entry in this category is ${Q3} ${UNMARK}`;
const YEAR = [
  [period('q1', '2026-01-01', '2026-03-31'), work('a', on('2026-02-10'))],
  [period('q2', '2026-04-01', '2026-06-30'), work('b', on('2026-05-10'))],
  [taxFiling('q3'), work('c')],
  [period('q4', '2026-10-01', '2026-12-31'), work('d', on('2026-11-10'))],
] as const;
const FOUR_PERIODS =
  '4 entries in this category are in periods you already filed: Q1 2026, Q2 2026, Q3 2026, +1 more. ' +
  'Switching would change those returns. ' +
  'Make a new category for new entries, or unmark those filings first.';

type Name = 'Zed Work' | 'Zed Solo' | 'Zed Job';

async function editorOf(app: Pick<ReturnType<typeof openFiled>, 'user'>) {
  const dialog = await screen.findByRole('dialog', { name: /^Edit (sub)?category$/ });
  await within(dialog).findByLabelText('Category name');
  return { dialog, user: app.user };
}

async function open(id: string, seed: readonly Statement[]) {
  const app = openFiled(`/settings/categories/${id}`, seed);
  const { dialog } = await editorOf(app);
  const kindOf = async (category: string) =>
    (await app.rows<{ kind: string }>('SELECT kind FROM categories WHERE id = ?', [category]))[0]
      ?.kind;
  return { ...app, dialog, kindOf };
}

type Open = Awaited<ReturnType<typeof open>>;

async function save({ user, dialog }: Pick<Open, 'user' | 'dialog'>, kind = 'Expense') {
  await user.click(within(dialog).getByRole('radio', { name: kind }));
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
}

const refusalOf = (name: Name, to = 'Expense') =>
  screen.findByRole('dialog', { name: `Can't switch "${name}" to ${to}` });

async function expectRefused(app: Open, text: string, name: Name = 'Zed Work') {
  await save(app);
  const refusal = await refusalOf(name);
  expect(within(refusal).getByText(text)).toBeVisible();
  expect(screen.queryByRole('dialog', { name: /^Switch "/ })).not.toBeInTheDocument();
  expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  expect(await app.kindOf('x-work')).toBe('income');
  return refusal;
}

/** The switch is allowed: the shipped dialog opens, and confirming it saves. */
async function expectSwitches(app: Open) {
  await save(app);
  const warning = await screen.findByRole('dialog', { name: 'Switch "Zed Solo" to Expense?' });
  await app.user.click(within(warning).getByRole('button', { name: 'Switch to Expense' }));
  expect(await screen.findByText('Saved.')).toBeVisible();
  expect(await app.kindOf('x-solo')).toBe('expense');
}

async function expectNotSaved(app: Pick<Open, 'rows'>) {
  expect(await screen.findByText("Couldn't save Zed Work. Nothing was changed.")).toBeVisible();
  expect(screen.queryByRole('dialog', { name: /^(Switch|Can't)/ })).not.toBeInTheDocument();
  expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  expect(await app.rows("SELECT kind FROM categories WHERE id = 'x-work'")).toEqual([
    { kind: 'income' },
  ]);
}

describe('the Kind switch refusal', () => {
  it('refuses with one Covered Entry, and saves nothing', async () => {
    const app = await open('x-work', seedOf([work('a')], taxFiling('q3')));
    const refusal = await expectRefused(app, ONE_ENTRY);
    expect(within(refusal).getAllByRole('button')).toHaveLength(1);
    expect(within(refusal).getByRole('button', { name: 'OK' })).toBeVisible();
    expect(refusal.querySelector('.press-guard')).toContainElement(
      within(refusal).getByRole('button', { name: 'OK' }),
    );
  });

  it('keeps the refusal open on a press beside it', async () => {
    const app = await open('x-work', seedOf([work('a')], taxFiling('q3')));
    const refusal = await expectRefused(app, ONE_ENTRY);
    await pressBeside(app.user);
    expect(refusal).toBeInTheDocument();
  });

  const warningOf = () => screen.findByRole('dialog', { name: 'Switch "Zed Solo" to Expense?' });

  it('keeps the allowed dialog open on a press beside it, and saves nothing', async () => {
    const app = await open('x-solo', seedOf([solo('a')]));
    await save(app);
    const warning = await warningOf();
    await pressBeside(app.user);
    expect(warning).toBeInTheDocument();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
    expect(await app.kindOf('x-solo')).toBe('income');
  });

  // jsdom does not run the CSS that holds the press back, so the class is what can be seen.
  it('guards both answers of the allowed dialog against a second press', async () => {
    const app = await open('x-solo', seedOf([solo('a')]));
    await save(app);
    const warning = await warningOf();
    const footer = warning.querySelector('.press-guard');
    for (const name of ['Cancel', 'Switch to Expense']) {
      expect(footer).toContainElement(within(warning).getByRole('button', { name }));
    }
  });

  it('refuses with several Covered Entries', async () => {
    const app = await open('x-work', seedOf([work('a'), work('b')], taxFiling('q3')));
    await expectRefused(app, `2 entries in this category are ${Q3} ${UNMARK}`);
  });

  it('names three periods, then how many more', async () => {
    const app = await open(
      'x-work',
      seedOf(
        YEAR.map(([, entry]) => entry),
        ...YEAR.map(([filing]) => filing),
      ),
    );
    await expectRefused(app, FOUR_PERIODS);
  });

  it('adds how to see the one period with Tax off', async () => {
    const seed = [...ONBOARDED, ...BUSINESS_SEED, ...CATEGORIES, ...entrySeed([work('a')])];
    const app = await open('x-work', [...seed, taxFiling('q3')]);
    await expectRefused(app, `${ONE_ENTRY} Turn on Tax to see it.`);
  });

  it('adds how to see several periods with Tax off', async () => {
    const entries = entrySeed(YEAR.map(([, entry]) => entry));
    const seed = [...ONBOARDED, ...BUSINESS_SEED, ...CATEGORIES, ...entries];
    const app = await open('x-work', [...seed, ...YEAR.map(([filing]) => filing)]);
    await expectRefused(app, `${FOUR_PERIODS} Turn on Tax to see them.`);
  });

  it.each(['OK', 'Escape'])(
    '%s closes only the refusal, keeps the changes, and Save refuses again',
    async (way) => {
      const app = await open('x-work', seedOf([work('a')], taxFiling('q3')));
      const { user, dialog } = app;
      const name = within(dialog).getByLabelText('Category name');
      await user.clear(name);
      await user.type(name, 'Zed Trade');
      const colours = within(dialog).getByRole('group', { name: 'Colour' });
      const swatch = within(colours).getAllByRole('button')[2];
      if (!swatch) throw new Error('no swatch');
      await user.click(swatch);
      await save(app);
      const refusal = await refusalOf('Zed Trade' as Name);
      if (way === 'OK') await user.click(within(refusal).getByRole('button', { name: 'OK' }));
      else await user.keyboard('{Escape}');
      expect(refusal).not.toBeInTheDocument();
      expect(dialog).toBeVisible();
      await waitFor(() => {
        expect(dialog).toContainElement(document.activeElement as HTMLElement);
      });
      expect(name).toHaveValue('Zed Trade');
      expect(swatch).toHaveAttribute('aria-pressed', 'true');
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(await refusalOf('Zed Trade' as Name)).toBeVisible();
      expect(await app.kindOf('x-work')).toBe('income');
    },
  );

  it('puts the focus back on Save after Cancel, keeps the changes, and saves nothing', async () => {
    const app = await open('x-solo', seedOf([solo('a')]));
    const { user, dialog } = app;
    const name = within(dialog).getByLabelText('Category name');
    await user.clear(name);
    await user.type(name, 'Zed Trade');
    await save(app);
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed Trade" to Expense?' });
    await user.click(within(warning).getByRole('button', { name: 'Cancel' }));
    expect(warning).not.toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Save' })).toHaveFocus();
    });
    expect(name).toHaveValue('Zed Trade');
    expect(within(dialog).getByRole('radio', { name: 'Expense' })).toBeChecked();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
    expect(await app.kindOf('x-solo')).toBe('income');
  });

  it('puts the focus back in the name field after Save by Enter and OK', async () => {
    const app = await open('x-work', seedOf([work('a')], taxFiling('q3')));
    const { user, dialog } = app;
    const name = within(dialog).getByLabelText('Category name');
    await user.click(within(dialog).getByRole('radio', { name: 'Expense' }));
    await user.type(name, '{Enter}');
    const refusal = await refusalOf('Zed Work');
    await user.click(within(refusal).getByRole('button', { name: 'OK' }));
    expect(refusal).not.toBeInTheDocument();
    await waitFor(() => {
      expect(name).toHaveFocus();
    });
  });

  it('counts the Entries of a Subcategory', async () => {
    const entry = work('a', { subcategoryId: cat('x-job') });
    const app = await open('x-work', seedOf([entry], taxFiling('q3')));
    await expectRefused(app, ONE_ENTRY);
  });

  // A Loan Payment flips no Refund, so the shipped dialog would not have asked either.
  it('counts a Loan Payment, also where the switch has no other impact', async () => {
    const entry = solo('a', { kind: 'loan-payment', loanId: 'loan-1' });
    const app = await open('x-solo', seedOf([entry], taxFiling('q3')));
    await save(app);
    const refusal = await refusalOf('Zed Solo');
    expect(within(refusal).getByText(ONE_ENTRY)).toBeVisible();
    expect(await app.kindOf('x-solo')).toBe('income');
  });

  it('counts an untaxed Entry', async () => {
    const entry = work('a', { taxRate: null, taxAmount: null });
    const app = await open('x-work', seedOf([entry], taxFiling('q3')));
    await expectRefused(app, ONE_ENTRY);
  });

  it.each([
    ['a waiting', 'scheduled'],
    ['a Skipped', 'skipped'],
  ] as const)('does not count %s Entry', async (_, status) => {
    const app = await open('x-solo', seedOf([solo('a', { status })], taxFiling('q3')));
    await expectSwitches(app);
  });

  it('refuses a level move under a main Category of the other Kind', async () => {
    const app = await open('x-solo', seedOf([solo('a')], taxFiling('q3')));
    const { user, dialog } = app;
    await user.click(within(dialog).getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Make Subcategory' }));
    const picker = await screen.findByRole('dialog', { name: 'Select parent category' });
    await user.click(within(picker).getByRole('button', { name: 'Zed Cost' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(await refusalOf('Zed Solo')).getByText(ONE_ENTRY)).toBeVisible();
    expect(await app.rows("SELECT kind, parent_id FROM categories WHERE id = 'x-solo'")).toEqual([
      { kind: 'income', parent_id: null },
    ]);
  });

  // `entries WHERE category_id` is the read of the Entry facts alone.
  it.each(['tax_filings', 'books', 'entries WHERE category_id'])(
    'saves nothing and says so when reading %s fails',
    async (from) => {
      const app = openFiled('/settings/categories/x-work', seedOf([work('a')], taxFiling('q3')));
      app.fail(from);
      const { dialog, user } = await editorOf(app);
      await save({ user, dialog });
      await expectNotSaved(app);
    },
  );

  it('saves nothing and says so when a later read of the Entry facts fails', async () => {
    const app = await open('x-work', seedOf([work('a')], taxFiling('q3')));
    const refusal = await expectRefused(app, ONE_ENTRY);
    await app.user.click(within(refusal).getByRole('button', { name: 'OK' }));
    app.fail('entries WHERE category_id');
    // Coming back to the window reads again.
    await act(async () => {
      window.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
    await app.user.click(within(app.dialog).getByRole('button', { name: 'Save' }));
    await expectNotSaved(app);
  });

  // `openFiled` cannot hold a read back, so this one starts on the controlled database.
  it('waits for the filings when Save is pressed before they are read', async () => {
    let release: () => void = () => undefined;
    const held = controlledStart(seedOf([solo('a')], taxFiling('q3')));
    held.control.holdReads = {
      match: /FROM tax_filings/,
      until: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    renderApp({ path: '/settings/categories/x-solo', start: held.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { dialog } = await editorOf({ user });
    await save({ user, dialog });
    expect(screen.queryByRole('dialog', { name: /^(Switch|Can't)/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
    release();
    expect(await refusalOf('Zed Solo')).toBeVisible();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });
});

describe('the Tax setting a Kind switch reads', () => {
  const TAX_OFF = [...ONBOARDED, ...BUSINESS_SEED, ...CATEGORIES];
  const TAX_TOTALS =
    "Past Income, Expense and tax totals will update. Account balances won't change.";

  /** Opens the editor while the Tax setting cannot be read. */
  async function openUnread(id: string, seed: readonly Statement[]) {
    const read = vi.fn(() => Promise.reject(new Error('disk read failed')));
    taxRead.before = read;
    const app = await open(id, seed);
    expect(read).toHaveBeenCalled();
    return app;
  }

  it('does not say Tax is off when its read failed before and works at Save', async () => {
    const app = await openUnread('x-work', seedOf([work('a')], taxFiling('q3')));
    taxRead.before = null;
    await expectRefused(app, ONE_ENTRY);
  });

  it('still says how to see the period when Tax is really off', async () => {
    const seed = [...TAX_OFF, ...entrySeed([work('a')]), taxFiling('q3')];
    const app = await openUnread('x-work', seed);
    taxRead.before = null;
    await expectRefused(app, `${ONE_ENTRY} Turn on Tax to see it.`);
  });

  it('names the tax totals in the allowed dialog when the read works at Save', async () => {
    const app = await openUnread('x-solo', seedOf([solo('a')]));
    taxRead.before = null;
    await save(app);
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed Solo" to Expense?' });
    expect(within(warning).getByText(TAX_TOTALS)).toBeVisible();
  });

  it('waits for the setting when Save is pressed before it is read', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    taxRead.before = () => held;
    const app = await open('x-work', seedOf([work('a')], taxFiling('q3')));
    await save(app);
    expect(screen.queryByRole('dialog', { name: /^(Switch|Can't)/ })).not.toBeInTheDocument();
    release();
    expect(within(await refusalOf('Zed Work')).getByText(ONE_ENTRY)).toBeVisible();
    expect(await app.kindOf('x-work')).toBe('income');
  });

  it('saves nothing and says so when the read fails again', async () => {
    const app = await openUnread('x-work', seedOf([work('a')], taxFiling('q3')));
    await save(app);
    await expectNotSaved(app);
  });
});

describe('long names on the Categories screen', () => {
  const LONG = 'Z'.repeat(100);
  const seed = taxSeed(
    ...categorySeed([testCategory({ id: cat('x-long'), name: LONG, sortOrder: 20 })]),
    ...entrySeed([sale('a', { categoryId: cat('x-long'), direction: 'outflow' })]),
  );

  // jsdom does no layout, so the classes are what can be seen.
  it('wraps the name in its row', async () => {
    openFiled('/settings/categories', seed);
    const row = await screen.findByRole('link', { name: LONG });
    expect(within(row).getByText(LONG)).toHaveClass('min-w-0', 'wrap-anywhere');
  });

  it('wraps the name in the title of the Kind switch dialog', async () => {
    const app = await open('x-long', seed);
    await save(app, 'Income');
    const warning = await screen.findByRole('dialog', { name: `Switch "${LONG}" to Income?` });
    expect(warning).toHaveClass('grid-cols-1');
    expect(within(warning).getByText(`Switch "${LONG}" to Income?`)).toHaveClass(
      'min-w-0',
      'wrap-anywhere',
    );
  });
});
