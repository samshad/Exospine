/** An edit of an archived Loan makes no Installments; Restore spreads the plan as it was edited. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { archived, COUNT, FLEXIBLE, openArchived } from './helpers/archived-loan-edit';
import { installmentLoanSeed } from './helpers/installment-seed';
import { paid } from './helpers/loan-edit-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('an edit of an archived Loan', () => {
  it('only the name: keeps the remembered count and the payment', async () => {
    const app = await openArchived(archived(4));
    expect(app.preview()).toBe('4 installments of $250.00 CAD, Dec 5, 2026 to Mar 5, 2027');
    await app.type('Loan name', 'Auto');
    await app.save();
    expect(await app.stored()).toEqual({
      waits: [],
      total: 4,
      remembered: 4,
      payment: 25000,
      archived: 1,
    });
    expect(await app.restore()).toBe(true);
    expect(await app.waiting()).toEqual([25000, 25000, 25000, 25000]);
  });

  it('only the amount: nothing waits, and Restore spreads the new amount once', async () => {
    const app = await openArchived(archived(4));
    await app.type('Loan amount', '1200');
    expect(app.preview()).toBe('4 installments of $300.00 CAD, Dec 5, 2026 to Mar 5, 2027');
    await app.save();
    expect(await app.stored()).toEqual({
      waits: [],
      total: 4,
      remembered: 4,
      payment: 30000,
      archived: 1,
    });
    expect(await app.restore()).toBe(true);
    expect(await app.waiting()).toEqual([30000, 30000, 30000, 30000]);
  });

  it('4 to 6: remembers 6, and Restore makes 6', async () => {
    const app = await openArchived(archived(4));
    await app.type(COUNT, '6');
    expect(app.preview()).toMatch(/^6 installments of \$166\.67/);
    await app.save();
    expect(await app.stored()).toEqual({
      waits: [],
      total: 6,
      remembered: 6,
      payment: 16667,
      archived: 1,
    });
    expect(await app.restore()).toBe(true);
    const waiting = await app.waiting();
    expect(waiting).toHaveLength(6);
    expect(waiting.reduce((sum, amount) => sum + amount, 0)).toBe(100000);
  });

  it('4 to 6 with one payment made: remembers the 5 that are left', async () => {
    const app = await openArchived([...archived(3), ...paid()]);
    await app.type(COUNT, '6');
    expect(app.preview()).toMatch(/^5 installments of \$150\.00/);
    await app.save();
    expect(await app.stored()).toEqual({
      waits: [],
      total: 6,
      remembered: 5,
      payment: 15000,
      archived: 1,
    });
    expect(await app.restore()).toBe(true);
    expect(await app.waiting()).toEqual([15000, 15000, 15000, 15000, 15000]);
  });

  it('Flexible to Installments: remembers the new plan', async () => {
    const app = await openArchived(archived(null, FLEXIBLE));
    expect(app.preview()).toBeNull();
    await app.plan('Installments');
    await app.type(COUNT, '5');
    expect(app.preview()).toMatch(/^5 installments of \$200\.00/);
    await app.save();
    expect(await app.stored()).toEqual({
      waits: [],
      total: 5,
      remembered: 5,
      payment: 20000,
      archived: 1,
    });
    expect(await app.restore()).toBe(true);
    expect(await app.waiting()).toEqual([20000, 20000, 20000, 20000, 20000]);
  });

  it('Installments to Flexible: forgets the plan, and Restore does not ask for it', async () => {
    const app = await openArchived(archived(4));
    await app.plan('Flexible');
    expect(app.preview()).toBeNull();
    await app.save();
    expect(await app.stored()).toEqual({
      waits: [],
      total: null,
      remembered: null,
      payment: null,
      archived: 1,
    });
    expect(await app.restore()).toBe(false);
    expect(await app.waiting()).toEqual([]);
  });
});

it('an edit of an open Loan from 4 to 5 replaces its Installments and remembers no count', async () => {
  const app = await openArchived(installmentLoanSeed());
  await app.type(COUNT, '5');
  await app.save();
  expect(await app.stored()).toEqual({
    waits: [20000, 20000, 20000, 20000, 20000],
    total: 5,
    remembered: null,
    payment: 20000,
    archived: 0,
  });
});
