// @vitest-environment jsdom
import { bookSeed, entrySeed } from '@/db/testing';
import { type BookScope, HOME_BOOK_ID } from '@/domain';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { waitingDue } from './helpers/overview-seed';
import { ONBOARDED } from './helpers/render-app';
import {
  balances,
  chipReads,
  chips,
  endChipTest,
  EVER_READ,
  FILINGS_READ,
  oneBook,
  openChip,
  PERSONS,
  Q3_SALE,
  shopOnly,
  showBook,
  startChipTest,
  SWITCH_READ,
} from './helpers/tax-chip-seed';
import { BUSINESS_SEED, sale, SHOP, TAX_ON, taxSeed } from './helpers/tax-entry-seed';
import { CONSULTING, settle } from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startChipTest);
afterEach(endChipTest);

const view = (scope: BookScope) => {
  useBookScopeStore.setState({ scope });
};

describe('what the Tax Chip on Overview says', () => {
  it.each([
    ['P1', 'a running period', 'Q4 2026 · To pay $40.00 CAD so far'],
    ['P2', 'an ended period', 'Q3 2026 · Not filed · To pay $300.00 CAD'],
    ['P3', 'tax to get back', 'Q3 2026 · Not filed · To get back $85.00 CAD'],
    ['P4', 'a partly filed period', 'Q3 2026 · Partly filed · To pay $300.00 CAD'],
    ['P6', 'two currencies', 'Q4 2026 · 2 currencies'],
  ] as const)('%s: %s', async (person, _, text) => {
    openChip(PERSONS[person]);
    await chipReads(text);
  });

  it('P5: a filed period, with no amount', async () => {
    vi.setSystemTime(new Date('2026-09-25T15:00:00Z'));
    openChip(PERSONS.P5);
    await chipReads('Q3 2026 · Filed');
  });

  it.each([
    ['P7 with all Books', PERSONS.P7, null, 'Q4 2026 · To pay $50.00 CAD so far'],
    ['P7 with the shop alone', PERSONS.P7, SHOP, 'Q4 2026 · To pay $40.00 CAD so far'],
    ['P7 with consulting alone', PERSONS.P7, CONSULTING, 'Q4 2026 · To pay $10.00 CAD so far'],
    [
      'P8 with all Books',
      PERSONS.P8,
      null,
      'Consulting · Q3 2026 · Not filed · To pay $310.00 CAD',
    ],
    ['P8 with the shop alone', PERSONS.P8, SHOP, 'Q4 2026 · To pay $40.00 CAD so far'],
  ])('%s', async (_, seed, book, text) => {
    if (book !== null) view(oneBook(book.id));
    openChip(seed);
    await chipReads(text);
  });
});

describe('where the Tax Chip stands', () => {
  const title = () => screen.getByRole('heading', { name: 'Your Money Overview' });
  const follows = (first: Node, next: Node) =>
    (first.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

  it('comes after the Due Strip, in the document and in the Tab order', async () => {
    const app = openChip([...PERSONS.P1, ...entrySeed([waitingDue('due', 'Rent', '2026-10-10')])]);
    const chip = await chipReads('Q4 2026 · To pay $40.00 CAD so far');
    const strip = await screen.findByRole('region', { name: 'Due now' });
    expect(follows(strip, chip)).toBe(true);
    expect(follows(chip, title())).toBe(true);
    const last = within(strip).getAllByRole('button').at(-1);
    last?.focus();
    expect(last).toHaveFocus();
    await app.user.tab();
    expect(chip).toHaveFocus();
  });

  it('stands alone above the title when nothing is due', async () => {
    openChip(PERSONS.P1);
    const chip = await chipReads('Q4 2026 · To pay $40.00 CAD so far');
    expect(screen.queryByRole('region', { name: 'Due now' })).toBeNull();
    expect(follows(chip, title())).toBe(true);
  });
});

describe('when there is no Tax Chip', () => {
  const noChip = async () => {
    expect(await balances()).toBeInTheDocument();
    await settle();
    expect(chips()).toEqual([]);
    expect(screen.queryByText('Could not load your tax status.')).toBeNull();
  };
  const CHIP = 'Q3 2026 · Not filed · To pay $300.00 CAD';
  /** The shop with no filing opens on the year. */
  const YEAR_CHIP = '2026 · To pay $300.00 CAD so far';

  it('on Home, where the Tax switch is not read', async () => {
    view(oneBook(HOME_BOOK_ID));
    const app = openChip(PERSONS.P2);
    await noChip();
    expect(app.asked(SWITCH_READ)).toBe(0);
    showBook(SHOP.id);
    await chipReads(CHIP);
    expect(app.asked(SWITCH_READ)).toBeGreaterThan(0);
  });

  it('with Tax off, where no filing and no tax is read', async () => {
    const off = openChip(PERSONS.P2.filter((statement) => statement !== TAX_ON));
    await noChip();
    expect(off.answered(SWITCH_READ)).toBeGreaterThan(0);
    expect(off.asked(FILINGS_READ)).toBe(0);
    expect(off.asked(EVER_READ)).toBe(0);
    cleanup();
    const on = openChip(PERSONS.P2);
    await chipReads(CHIP);
    expect(on.asked(FILINGS_READ)).toBeGreaterThan(0);
    expect(on.asked(EVER_READ)).toBeGreaterThan(0);
  });

  it('with no business Book', async () => {
    openChip([...ONBOARDED, TAX_ON]);
    await noChip();
    cleanup();
    openChip(shopOnly([], [Q3_SALE]));
    await chipReads(YEAR_CHIP);
  });

  it('with an archived business Book only', async () => {
    const [, account] = BUSINESS_SEED;
    if (account === undefined) throw new Error('no business account');
    const rest = [account, ...entrySeed([Q3_SALE])];
    openChip([
      ...ONBOARDED,
      TAX_ON,
      ...bookSeed([SHOP]),
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: [SHOP.id] },
      ...rest,
    ]);
    await noChip();
    cleanup();
    openChip([...ONBOARDED, TAX_ON, ...bookSeed([SHOP]), ...rest]);
    await chipReads(YEAR_CHIP);
  });

  it('with nothing taxed or filed', async () => {
    const untaxed = sale('plain', { taxRate: null, taxAmount: null });
    const app = openChip(taxSeed(...entrySeed([untaxed])));
    await noChip();
    expect(app.answered(EVER_READ)).toBeGreaterThan(0);
    expect(app.answered(FILINGS_READ)).toBeGreaterThan(0);
    cleanup();
    openChip(shopOnly([], [untaxed, Q3_SALE]));
    await chipReads(YEAR_CHIP);
  });
});
