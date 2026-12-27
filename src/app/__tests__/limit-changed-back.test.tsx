/**
 * A refused Category limit is told also when the Budget's currency is changed BACK before the app
 * looks at the limit (#700). The mode's twin is in `db/__tests__/limit-held-back.test.ts`.
 */
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import {
  changeCurrency,
  openPlan,
  PETS,
  storedCurrency,
  storedLimit,
  typeLimit,
} from './helpers/limit-currency';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

it('a refused limit is told when the currency went to yen and back to dollars', async () => {
  const app = await openPlan(30000);
  app.refuseOnly(PETS);
  await typeLimit(app, '75');
  await screen.findByText(KEPT_LINE);
  await changeCurrency(app, 'JPY', '400');
  expect(await storedCurrency(app)).toBe('JPY');
  app.refuse();
  await changeCurrency(app, 'CAD', '400');
  expect(app.unsaved()).toBe(2);
  app.work();
  await act(() => vi.advanceTimersByTimeAsync(30_000));
  await app.settle();

  expect(app.unsaved()).toBe(0);
  expect(await storedCurrency(app)).toBe('CAD');
  expect(await storedLimit(app)).toMatchObject({ limit_amount: 30000 });
  expect(screen.queryAllByText("Couldn't save Zed Pets. Nothing was changed.")).toHaveLength(1);
});
