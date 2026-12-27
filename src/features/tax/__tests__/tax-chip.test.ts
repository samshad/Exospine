/** The words of the Tax Chip: every row of the build plan's table but the error. */
import { describe, expect, it, vi } from 'vitest';

import {
  parseCivilDate,
  periodOf,
  quarterOf,
  type Book,
  type BookId,
  type CurrencyCode,
  type Period,
  type TotalAmount,
} from '@/domain';

import { taxChipTexts } from '../model/tax-chip';

const day = (text: string) => {
  const parsed = parseCivilDate(text);
  if (!parsed.ok) throw new Error('fixture');
  return parsed.value;
};

const consulting: Book = {
  id: 'consulting' as BookId,
  name: 'Consulting',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
};
const Q3 = quarterOf(day('2026-07-01'));
const Q4 = quarterOf(day('2026-10-01'));
const USD = 'USD' as CurrencyCode;

/** Stands for the person's own format: it keeps a minus sign it is given. */
const format = (_currency: CurrencyCode, amount: TotalAmount): string => {
  if (typeof amount !== 'number') return 'Too large to show';
  const digits = (Math.abs(amount) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
  return `${amount < 0 ? '-' : ''}$${digits}`;
};

const net = (amount: TotalAmount) => ({ kind: 'net' as const, currency: USD, net: amount });
const nothing = { kind: 'none' as const };
const currencies = { kind: 'currencies' as const, count: 2 };

type Chip = Parameters<typeof taxChipTexts>[0]['chip'];

/** The chip as a person reads it, with and without a Book name, and every call of the format. */
function read(period: Period, chip: Chip) {
  const amountText = vi.fn(format);
  const [plain, named] = [null, consulting.id].map((bookId) => {
    const { bookName, parts } = taxChipTexts({
      target: { period, pick: bookId ?? 'all', bookId },
      chip,
      books: [consulting],
      amountText,
    });
    return [bookName, ...parts].filter((part) => part !== null).join(' · ');
  });
  return { plain, named, amountText };
}

const running = (chip: Partial<Chip>): Chip => ({
  status: 'none',
  hasEnded: false,
  net: nothing,
  ...chip,
});
const ended = (chip: Partial<Chip>): Chip => ({ ...running(chip), hasEnded: true });

const ROWS: readonly (readonly [string, Period, Chip, string])[] = [
  ['running, to pay', Q4, running({ net: net(124000) }), 'Q4 2026 · To pay $1,240.00 so far'],
  ['running, zero', Q4, running({ net: net(0) }), 'Q4 2026 · Nothing to pay so far'],
  ['running, no Entry', Q4, running({}), 'Q4 2026 · Nothing to pay so far'],
  ['running, to get back', Q4, running({ net: net(-8500) }), 'Q4 2026 · To get back $85.00 so far'],
  ['running, currencies', Q4, running({ net: currencies }), 'Q4 2026 · 2 currencies'],
  ['running, too large', Q4, running({ net: net('too-large') }), 'Q4 2026 · Too large to show'],
  [
    'running, partly filed',
    Q4,
    running({ status: 'partly-filed', net: net(124000) }),
    'Q4 2026 · To pay $1,240.00 so far',
  ],
  [
    'running, partly filed, currencies',
    Q4,
    running({ status: 'partly-filed', net: currencies }),
    'Q4 2026 · 2 currencies',
  ],
  ['ended, to pay', Q3, ended({ net: net(124000) }), 'Q3 2026 · Not filed · To pay $1,240.00'],
  [
    'ended, to get back',
    Q3,
    ended({ net: net(-8500) }),
    'Q3 2026 · Not filed · To get back $85.00',
  ],
  ['ended, nothing', Q3, ended({}), 'Q3 2026 · Not filed · Nothing to pay'],
  ['ended, zero', Q3, ended({ net: net(0) }), 'Q3 2026 · Not filed · Nothing to pay'],
  ['ended, currencies', Q3, ended({ net: currencies }), 'Q3 2026 · Not filed · 2 currencies'],
  [
    'ended, too large',
    Q3,
    ended({ net: net('too-large') }),
    'Q3 2026 · Not filed · Too large to show',
  ],
  [
    'ended, partly filed',
    Q3,
    ended({ status: 'partly-filed', net: net(124000) }),
    'Q3 2026 · Partly filed · To pay $1,240.00',
  ],
  [
    'ended, partly filed, to get back',
    Q3,
    ended({ status: 'partly-filed', net: net(-8500) }),
    'Q3 2026 · Partly filed · To get back $85.00',
  ],
  [
    'ended, partly filed, nothing',
    Q3,
    ended({ status: 'partly-filed' }),
    'Q3 2026 · Partly filed · Nothing to pay',
  ],
  [
    'ended, partly filed, currencies',
    Q3,
    ended({ status: 'partly-filed', net: currencies }),
    'Q3 2026 · Partly filed · 2 currencies',
  ],
  [
    'ended, partly filed, too large',
    Q3,
    ended({ status: 'partly-filed', net: net('too-large') }),
    'Q3 2026 · Partly filed · Too large to show',
  ],
  ['filed', Q3, ended({ status: 'filed', net: net(124000) }), 'Q3 2026 · Filed'],
  ['filed, still running', Q4, running({ status: 'filed', net: net(124000) }), 'Q4 2026 · Filed'],
  [
    'a month',
    periodOf('month', day('2026-10-01')),
    running({ status: 'filed' }),
    'Oct 2026 · Filed',
  ],
];

describe('taxChipTexts', () => {
  it.each(ROWS)('reads %s, with and without a Book name', (_name, period, chip, text) => {
    const { plain, named } = read(period, chip);
    expect(plain).toBe(text);
    expect(named).toBe(`Consulting · ${text}`);
    expect(named).not.toMatch(/overdue|due/i);
  });

  it('keeps the Book name apart from the parts', () => {
    const texts = taxChipTexts({
      target: { period: Q3, pick: consulting.id, bookId: consulting.id },
      chip: ended({ net: net(31000) }),
      books: [consulting],
      amountText: format,
    });
    expect(texts).toEqual({
      bookName: 'Consulting',
      parts: ['Q3 2026', 'Not filed', 'To pay $310.00'],
    });
  });

  it.each([
    ['nothing to pay', nothing],
    ['a net of zero', net(0)],
    ['several currencies', currencies],
  ])('asks for no amount with %s', (_name, amount) => {
    expect(read(Q3, ended({ net: amount })).amountText).not.toHaveBeenCalled();
  });

  it('asks for the amount in its own currency', () => {
    expect(read(Q3, ended({ net: net(124000) })).amountText).toHaveBeenCalledWith(USD, 124000);
  });
});
