import {
  type Account,
  type AccountId,
  type Book,
  type BookId,
  type Category,
  type CategoryId,
  type CurrencyCode,
  utcMillis,
} from '@/domain';

/** The fixed clock of the demo data: every stamp is this, so a reload writes the same rows. */
export const DEMO_NOW = utcMillis(1_765_000_000_000);

const CAD = 'CAD' as CurrencyCode;
const EUR = 'EUR' as CurrencyCode;

export const ACC = {
  chequing: 'demo-acc-chequing' as AccountId,
  card: 'demo-acc-card' as AccountId,
  euro: 'demo-acc-euro' as AccountId,
  old: 'demo-acc-old' as AccountId,
} as const;

export const BOOK_STUDIO = 'demo-book-studio' as BookId;

const account = (id: AccountId, name: string, o: Partial<Account>): Account => ({
  id,
  name,
  type: 'checking',
  last4: null,
  currency: CAD,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
  ...o,
});

export const CHEQUING = account(ACC.chequing, 'Everyday Chequing', { last4: '4821' });

export const DEMO_ACCOUNTS: readonly Account[] = [
  CHEQUING,
  account(ACC.card, 'Travel Card', { type: 'credit-card', last4: '9034' }),
  account(ACC.euro, 'Euro Savings', { type: 'savings', currency: EUR }),
  account(ACC.old, 'Old Savings', { type: 'savings' }),
];

export const DEMO_BOOKS: readonly Book[] = [
  {
    id: BOOK_STUDIO,
    name: 'Studio',
    kind: 'business',
    colour: null,
    icon: null,
    sortOrder: 1,
    isDefault: false,
    isArchived: false,
  },
];

const category = (id: string, name: string, kind: Category['kind'], parent?: string): Category => ({
  id: id as CategoryId,
  name,
  kind,
  parentId: (parent ?? null) as CategoryId | null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
});

/** Custom Categories; the Starter Categories come from first run. Mains first, then their Subcategories. */
export const DEMO_CATEGORIES: readonly Category[] = [
  category('demo-cat-pets', 'Pets', 'expense'),
  category('demo-cat-freelance', 'Freelance', 'income'),
  category('demo-sub-vet', 'Vet', 'expense', 'demo-cat-pets'),
  category('demo-sub-food', 'Pet food', 'expense', 'demo-cat-pets'),
  category('demo-sub-coffee', 'Coffee', 'expense', 'cat-dining-out'),
  category('demo-sub-takeout', 'Takeout', 'expense', 'cat-dining-out'),
];
