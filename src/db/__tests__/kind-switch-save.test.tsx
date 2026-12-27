/** The save of a Category that somebody waits on: what it reads, guards and answers (#738). */
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import { type CategoryId, planLevelMove, utcMillis } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';

import { restyleCategoryStatement } from '../repositories/categories-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { reportStateOf } from '../testing/saved-report-fixture';
import { BANK, FEES, filing, openKindSwitch, SALES, toIncome } from './kind-switch-setup';

const REPORT_ON_BANK = setDevicePreferenceStatement(
  'customReportLast',
  JSON.stringify(reportStateOf({ categoryIds: [FEES.id], subcategoryIds: [BANK.id] })),
);

it('refuses with a filing on record, and writes nothing', async () => {
  const app = await openKindSwitch(filing());
  const before = app.sent.length;
  const result = await act(() => app.save(toIncome({ name: 'Consulting' })));
  expect(result).toMatchObject({ kind: 'refused', storedName: 'Fees', taxOn: false });
  expect(app.sent.length).toBe(before);
});

it('without Entries, switches beside a filing', async () => {
  const app = await openKindSwitch(filing());
  await act(() => app.save({ ...SALES, kind: 'expense' }));
  expect(await app.kindOf(SALES.id)).toBe('expense');
});

it('a save that changes no Kind does not write it, and has no guard', async () => {
  const app = await openKindSwitch(filing());
  await act(() => app.save({ ...FEES, name: 'Costs' }));
  const last = app.sent.at(-1) ?? [];
  const plain = restyleCategoryStatement({ ...FEES, name: 'Costs' }, utcMillis(0));
  expect(last.map(({ sql }) => sql)).toEqual([plain.sql]);
});

it('says that it could not be checked when the check fails three times, not that nothing changed', async () => {
  const app = await openKindSwitch();
  const query = app.database.client.query.bind(app.database.client);
  app.disk.write = async (...write) => {
    await app.works(...write);
    app.database.client.query = () => Promise.reject(new Error('unreadable'));
  };
  await act(() => expect(app.save(toIncome())).rejects.toBeInstanceOf(UncheckedSaveError));
  app.database.client.query = query;
  expect(await app.kindOf(FEES.id)).toBe('income');
});

it('fails as not saved when the Category is gone already', async () => {
  const app = await openKindSwitch();
  const gone = { ...SALES, id: 'gone' as CategoryId, kind: 'expense' } as const;
  await act(() => expect(app.save(gone)).rejects.toThrow('Not saved.'));
  expect(await app.kindOf(gone.id)).toBeUndefined();
});

it('is planned five times at most, then fails as not saved', async () => {
  const app = await openKindSwitch(filing({ taxLabel: 'none of these' }), {
    sql: 'UPDATE entries SET occurred_on = ?',
    params: ['2020-01-01'],
  });
  let tries = 0;
  app.disk.write = async (...write) => {
    tries += 1;
    await app.works([{ sql: 'UPDATE tax_filings SET updated_at = updated_at + 1' }]);
    return app.works(...write);
  };
  await act(() => expect(app.save(toIncome())).rejects.toThrow('Not saved.'));
  expect(tries).toBe(5);
  expect(await app.kindOf(FEES.id)).toBe('expense');
});

it.each([
  ['is held back whole', true],
  ['is written whole', false],
])('a level move to the other Kind %s, the Custom Report included', async (_name, filed) => {
  const app = await openKindSwitch(REPORT_ON_BANK);
  const report = () => getDevicePreference(app.storage, 'customReportLast');
  const before = await report();
  const plan = planLevelMove({ categoryId: BANK.id, parentId: SALES.id }, [FEES, BANK, SALES]);
  if (!plan.ok) throw new Error(plan.error);
  await app.keep(plan.value.category, { move: plan.value });
  if (filed) await app.works([filing()]);
  await app.storageBack();
  const [entry] = await app.storage.query('SELECT category_id FROM entries');
  expect(entry).toEqual({ category_id: filed ? 'fees' : 'sales' });
  expect(await app.kindOf(BANK.id)).toBe(filed ? 'expense' : 'income');
  if (filed) expect(await report()).toBe(before);
  else {
    expect(await report()).not.toBe(before);
    // A guard inside the upsert's SET would store 0 or 1 here.
    expect(await report()).toContain('sales');
  }
  expect(app.onLate).toHaveBeenCalledTimes(filed ? 1 : 0);
});
