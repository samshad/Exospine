// @vitest-environment node
import {
  buildDeleteBundle,
  type CategoryId,
  type Loan,
  type LoanId,
  planLevelMove,
  utcMillis,
} from '@/domain';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { listCategories } from '../repositories/categories-repository';
import { levelMoveStatements } from '../repositories/category-level-move-statements';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { getLoan } from '../repositories/loans-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';

const cid = (id: string) => id as CategoryId;
const lid = (id: string) => id as LoanId;
const loanUnder = (id: string, category: string | null): Loan =>
  testLoan({ id: lid(id), countedCategoryId: category === null ? null : cid(category) });

let database: Database;
beforeEach(async () => {
  database = await openBinDatabase();
  await writeBin(
    database,
    categorySeed([
      testCategory({ id: cid('car'), name: 'Car' }),
      testCategory({ id: cid('travel'), name: 'Travel' }),
      testCategory({ id: cid('fuel'), name: 'Fuel', parentId: cid('travel') }),
    ]),
  );
});

/** The move as the editor sends it, planned on what is stored now. */
async function moveTo(id: string, parent: string | null, at = 100): Promise<Statement[]> {
  const plan = planLevelMove(
    { categoryId: cid(id), parentId: parent === null ? null : cid(parent) },
    await listCategories(database.client),
  );
  if (!plan.ok) throw new Error(`refused: ${plan.error}`);
  return levelMoveStatements(plan.value, utcMillis(at), await listAllBinItems(database.client));
}

const countedOf = async (id: string) =>
  (await getLoan(database.client, lid(id)))?.loan.countedCategoryId;

const loanRows = () => database.client.query('SELECT * FROM loans ORDER BY id');
const stampOf = async (id: string) =>
  (
    await database.client.query<{ updated_at: number }>(
      'SELECT updated_at FROM loans WHERE id = ?',
      [id],
    )
  )[0]?.updated_at;

/** Puts a Loan and its payment under the same Category into Recently Deleted. */
const binLoan = (id: string, category: string) =>
  writeBin(
    database,
    deleteBundleStatements(
      buildDeleteBundle(
        [
          {
            type: 'loan',
            loan: loanUnder(id, category),
            entries: [
              loanRow(`${id}-pay`, lid(id), 'loan-payment', 5000, {
                accountId: null,
                categoryId: cid(category),
              }),
            ],
          },
        ],
        utcMillis(50),
        `g-${id}`,
      ),
    ),
  );

describe('a Category moves under another one: the Loan that counts under it', () => {
  it('follows to the main Category above, and no other Loan changes', async () => {
    await writeBin(database, [
      loanStatement(loanUnder('l-car', 'car')),
      loanStatement(loanUnder('l-none', null)),
      loanStatement(loanUnder('l-travel', 'travel')),
    ]);
    const [, ...others] = await loanRows();

    await writeBin(database, await moveTo('car', 'travel'));

    expect(await countedOf('l-car')).toBe('travel');
    expect((await loanRows()).slice(1)).toEqual(others);
  });

  it('takes a live and a deleted Loan along by their interest Category', async () => {
    const interest = (id: string) => testLoan({ id: lid(id), interestCategoryId: cid('car') });
    await writeBin(database, [loanStatement(interest('l-live'))]);
    await writeBin(
      database,
      deleteBundleStatements(
        buildDeleteBundle(
          [{ type: 'loan', loan: interest('l-bin'), entries: [] }],
          utcMillis(50),
          'g-int',
        ),
      ),
    );

    await writeBin(database, await moveTo('car', 'travel'));

    const live = await getLoan(database.client, lid('l-live'));
    expect(live?.loan.interestCategoryId).toBe('travel');
    expect((await listAllBinItems(database.client))[0]?.payload).toMatchObject({
      loan: { interestCategoryId: 'travel' },
    });
  });

  it.each(['level move', 'merge'])('ends under the Category above after a %s', async (write) => {
    await writeBin(database, [loanStatement(loanUnder('l-car', 'car'))]);
    await binLoan('l-bin', 'car');
    const { client } = database;
    if (write === 'merge') {
      const all = await listCategories(client);
      const [car, travel] = ['car', 'travel'].map((id) => all.find((c) => c.id === id));
      if (car === undefined || travel === undefined) throw new Error('no Category');
      const merged = await mergeCategoryStatements(client, car, travel, utcMillis(100));
      if (!merged.ok) throw new Error('refused');
      await writeBin(database, merged.value);
    } else {
      await writeBin(database, await moveTo('car', 'travel'));
    }
    expect(await countedOf('l-car')).toBe('travel');
    expect((await listAllBinItems(client))[0]?.payload).toMatchObject({
      loan: { countedCategoryId: 'travel' },
    });
  });

  it('gets a higher stamp, also when the Device clock is behind', async () => {
    await writeBin(database, [loanStatement(loanUnder('l-car', 'car'))]);
    await writeBin(database, [
      { sql: 'UPDATE loans SET updated_at = 5000 WHERE id = ?', params: ['l-car'] },
    ]);

    await writeBin(database, await moveTo('car', 'travel', 100));
    expect(await stampOf('l-car')).toBe(5001);
  });

  it('follows when the Loan was saved after the move was planned', async () => {
    const statements = await moveTo('car', 'travel');
    await writeBin(database, [loanStatement(loanUnder('l-late', 'car'))]);
    await writeBin(database, statements);
    expect(await countedOf('l-late')).toBe('travel');
  });

  it('ends the same when the same plan is written twice', async () => {
    await writeBin(database, [loanStatement(loanUnder('l-car', 'car'))]);
    await binLoan('l-bin', 'car');
    const statements = await moveTo('car', 'travel');

    await writeBin(database, statements);
    const [loans, items] = [await loanRows(), await listAllBinItems(database.client)];
    await writeBin(database, statements);

    expect(await loanRows()).toEqual(loans);
    expect((await listAllBinItems(database.client)).map((item) => item.payload)).toEqual(
      items.map((item) => item.payload),
    );
  });

  it('changes nothing when the database refuses one statement of the move', async () => {
    await writeBin(database, [loanStatement(loanUnder('l-car', 'car'))]);
    const before = await loanRows();
    const statements = await moveTo('car', 'travel');

    // The Category id is taken, so the last statement of the batch fails.
    const refused = categorySeed([testCategory({ id: cid('travel'), name: 'Again' })]);
    const result = await writeBin(database, [...statements, ...refused]);

    expect(result.saved).toBe(false);
    expect(await loanRows()).toEqual(before);
    const car = (await listCategories(database.client)).find((c) => c.id === 'car');
    expect(car?.parentId).toBeNull();
  });

  it('stays under the Category above when the moved one becomes a main Category again', async () => {
    await writeBin(database, [loanStatement(loanUnder('l-car', 'car'))]);
    await writeBin(database, await moveTo('car', 'travel'));
    await writeBin(database, await moveTo('car', null, 200));
    expect(await countedOf('l-car')).toBe('travel');
  });

  it('is left alone when a Subcategory moves', async () => {
    await writeBin(database, [loanStatement(loanUnder('l-travel', 'travel'))]);
    const before = await loanRows();
    await writeBin(database, await moveTo('fuel', 'car'));
    await writeBin(database, await moveTo('fuel', null, 200));
    expect(await loanRows()).toEqual(before);
  });
});

describe('a Category moves under another one: a deleted Loan', () => {
  it('follows in Recently Deleted and comes back under the Category above', async () => {
    await binLoan('l-bin', 'car');
    await writeBin(database, await moveTo('car', 'travel'));

    const [item] = await listAllBinItems(database.client);
    expect(item?.payload).toMatchObject({ loan: { countedCategoryId: 'travel' } });
    expect(item?.categoryIds).toEqual(['travel', 'car']);

    const restored = await planRestoreItem(database.client, item?.id ?? '', utcMillis(200));
    expect(restored.outcome.kind).toBe('restored');
    await writeBin(database, restored.statements);
    expect(await countedOf('l-bin')).toBe('travel');
    expect(
      await database.client.query('SELECT category_id, subcategory_id FROM entries WHERE id = ?', [
        'l-bin-pay',
      ]),
    ).toEqual([{ category_id: 'travel', subcategory_id: 'car' }]);

    // Pressed twice: the item is gone, so nothing more is written.
    const again = await planRestoreItem(database.client, item?.id ?? '', utcMillis(300));
    expect(again).toMatchObject({ statements: [], outcome: { kind: 'gone' } });
  });

  it('leaves a deleted Loan under another Category as it was', async () => {
    await binLoan('l-bin', 'travel');
    const before = await listAllBinItems(database.client);
    await writeBin(database, await moveTo('car', 'travel'));
    expect(await listAllBinItems(database.client)).toEqual(before);
  });
});
