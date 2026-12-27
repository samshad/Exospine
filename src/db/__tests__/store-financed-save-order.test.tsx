import { type CivilDate, type MinorUnits, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { byHand, financedLoan, openSaveApp, START } from './store-financed-save-setup';

const MARCH_1 = '2026-03-01' as CivilDate;

/** "Borrow more" of 200.00 on `occurredOn`, made after the start row. */
const borrowedMore = (occurredOn: CivilDate) =>
  entrySeed([
    loanRow('more', financedLoan().id, 'loan-principal', 20000, {
      occurredOn,
      direction: 'inflow',
      createdAt: utcMillis(9_000_000_000_000),
    }),
  ]);

type App = Awaited<ReturnType<typeof openSaveApp>>;

const moreRow = async (app: App) =>
  (await app.client.query(`SELECT * FROM entries WHERE id = 'more'`))[0];

describe('which Principal row a Loan edit takes for the start (#710)', () => {
  it('never takes the "Borrow more" row when the start row cannot be read', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan(), byHand());
    await app.write([
      ...borrowedMore(MARCH_1),
      {
        sql: `UPDATE entries SET occurred_on = '2026-01-00' WHERE kind = 'loan-principal' AND id <> 'more'`,
        params: [],
      },
    ]);
    const before = await moreRow(app);
    const wish = financedLoan({ principal: 230000 as MinorUnits });
    expect(await app.save(wish, undefined, '2026-04-01' as CivilDate)).toEqual({ kind: 'saved' });
    expect(await moreRow(app)).toEqual(before);
  });

  it('saves a rename when the rows already stand in the wrong order, and moves no money, date or tax', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan(), byHand());
    const early = '2026-01-05' as CivilDate;
    await app.write(borrowedMore(early));
    const rows = () =>
      app.client.query(
        `SELECT id, amount, occurred_on, tax_amount, tax_is_manual, created_at FROM entries ORDER BY id`,
      );
    const before = await rows();
    expect(
      await app.save(
        financedLoan({ name: 'Till', principal: 20000 as MinorUnits }),
        undefined,
        early,
      ),
    ).toEqual({
      kind: 'saved',
    });
    expect((await app.loanNow()).name).toBe('Till');
    expect(await rows()).toEqual(before);
    expect(before.some((row) => row.occurred_on === START)).toBe(true);
  });
});
