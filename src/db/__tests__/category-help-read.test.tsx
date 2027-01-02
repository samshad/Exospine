/** What the Category choice knows of a person's use of their Categories (#967, R13, R22). */
import { DEFAULT_ACCOUNT_ID, type AccountId } from '@/domain';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { testAccount, accountStatement } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testTransfer } from '../testing/entry-fixture';
import { entrySeed } from '../testing/seeds';
import {
  archive,
  cid,
  mount,
  openStored,
  seen,
  storedBooks,
  studio,
  used,
  WAIT,
} from './category-help-setup';

describe('how often each Category was used in the last 12 months', () => {
  it('counts 3 January 2026 and 2 January 2027, and not the day before or after (R13)', async () => {
    const database = await openStored([
      used('first-day', 'cat-groceries', '2026-01-03'),
      used('today', 'cat-groceries', '2027-01-02'),
      used('between', 'cat-groceries', '2026-07-01'),
      used('day-before', 'cat-health', '2026-01-02'),
      used('tomorrow', 'cat-housing', '2027-01-03'),
    ]);
    const app = mount(database);
    await app.settled();

    expect(seen(app.read()).recent).toEqual({ 'cat-groceries': 3 });
  });

  it('counts an Entry with a Subcategory for its main Category (R13)', async () => {
    const dentist = testCategory({
      id: cid('cat-health-dentist'),
      name: 'Dentist',
      parentId: cid('cat-health'),
    });
    const visit = used('visit', 'cat-health', '2026-12-01', { subcategoryId: dentist.id });
    const app = mount(await openStored([], [...categorySeed([dentist]), ...entrySeed([visit])]));
    await app.settled();

    const { recent, everUsed } = app.read().help;
    expect(recent.get(cid('cat-health'))).toBe(1);
    expect(everUsed?.has(cid('cat-health'))).toBe(true);
  });

  it('leaves out Scheduled Entries still to come or never recorded, and skipped ones (R13)', async () => {
    const database = await openStored([
      used('recorded', 'cat-groceries', '2026-12-01'),
      used('skipped', 'cat-transport', '2026-12-01', { status: 'skipped' }),
      used('to-come', 'cat-health', '2027-01-10', { status: 'scheduled' }),
      used('to-come-today', 'cat-housing', '2027-01-02', { status: 'scheduled' }),
      used('overdue', 'cat-shopping', '2026-12-01', { status: 'scheduled' }),
    ]);
    const app = mount(database);
    await app.settled();

    expect(seen(app.read()).recent).toEqual({ 'cat-groceries': 1 });
  });

  it('counts neither an Entry without a Category nor a Transfer (R13)', async () => {
    const savings = testAccount({ id: 'acc-savings' as AccountId, name: 'Savings' });
    const database = await openStored(
      [
        used('recorded', 'cat-groceries', '2026-12-01'),
        used('no-category', 'cat-groceries', '2026-12-02', { categoryId: null }),
      ],
      [
        accountStatement(savings),
        ...entrySeed(testTransfer('tg-1', DEFAULT_ACCOUNT_ID, savings.id)),
      ],
    );
    const app = mount(database);
    await app.settled();

    const { recent } = app.read().help;
    expect(recent.get(cid('cat-groceries'))).toBe(1);
    expect([...recent.values()].reduce((sum, count) => sum + count, 0)).toBe(1);
  });

  it('follows a newly saved Entry while the choice is open (R13)', async () => {
    const app = mount(await openStored([used('old', 'cat-groceries', '2026-12-01')]));
    await app.settled();
    expect(seen(app.read()).recent).toEqual({ 'cat-groceries': 1 });

    await app.saveEntry(used('new', 'cat-health', '2027-01-02'));

    await waitFor(() => {
      expect(seen(app.read()).recent).toEqual({ 'cat-groceries': 1, 'cat-health': 1 });
    }, WAIT);
    expect(seen(app.read()).everUsed).toEqual(['cat-groceries', 'cat-health']);
  });
});

describe('whether a Category was ever used', () => {
  it('knows one that only an older Entry used, and not one that nobody used (R22)', async () => {
    const app = mount(await openStored([used('old', 'cat-health', '2024-05-05')]));
    await app.settled();

    const { everUsed, recent } = app.read().help;
    expect(everUsed?.has(cid('cat-health'))).toBe(true);
    expect(everUsed?.has(cid('cat-shopping'))).toBe(false);
    expect(recent.get(cid('cat-health')) ?? 0).toBe(0);
  });

  it('knows Business Costs when an Entry used only a Subcategory of it (R22)', async () => {
    const costs = testCategory({ id: cid('cat-business-costs'), name: 'Business Costs' });
    const advertising = testCategory({
      id: cid('cat-business-costs-advertising'),
      name: 'Advertising',
      parentId: costs.id,
    });
    const flyers = used('flyers', 'cat-business-costs', '2024-05-05', {
      subcategoryId: advertising.id,
    });
    const app = mount(
      await openStored([], [...categorySeed([costs, advertising]), ...entrySeed([flyers])]),
    );
    await app.settled();

    expect(app.read().help.everUsed?.has(costs.id)).toBe(true);
  });
});

describe('whether there is a business Book', () => {
  it('says no with Home alone (R22)', async () => {
    const app = mount(await openStored());
    await app.settled();

    expect(app.read().help.hasBusinessBook).toBe(false);
  });

  it('says yes with another Book (R22)', async () => {
    const app = mount(await openStored([], storedBooks(studio)));
    await app.settled();

    expect(app.read().help.hasBusinessBook).toBe(true);
  });

  it('says no when every other Book is archived (R22)', async () => {
    const shop = { ...studio, id: 'book-shop' as typeof studio.id, name: 'Shop', sortOrder: 2 };
    const app = mount(
      await openStored([], [...storedBooks(studio, shop), archive(studio.id), archive(shop.id)]),
    );
    await app.settled();

    expect(app.read().help.hasBusinessBook).toBe(false);
  });

  it('does not count a Book whose kind this version cannot read (R22)', async () => {
    const kind = { sql: "UPDATE books SET kind = 'charity' WHERE id = ?", params: [studio.id] };
    const app = mount(await openStored([], [...storedBooks(studio), kind]));
    await app.settled();

    expect(app.read().help.hasBusinessBook).toBe(false);
  });

  it('follows a Book made while the choice is open (R22)', async () => {
    const app = mount(await openStored());
    await app.settled();
    expect(app.read().help.hasBusinessBook).toBe(false);

    await app.addBook();

    await waitFor(() => {
      expect(app.read().help.hasBusinessBook).toBe(true);
    }, WAIT);
  });
});
