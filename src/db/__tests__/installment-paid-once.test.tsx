import { loanStepOf, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { describe, expect, it } from 'vitest';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useResolve } from '../hooks/use-resolution-writes';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { keptThenSaved, payer, raced, setUp, TODAY, undoable } from './installment-race-setup';

describe('Payments kept while storage refuses writes', () => {
  it('Pay now twice pays once; the second gives nothing to undo', async () => {
    const setup = await setUp();
    const { press, late } = payer(setup.database, setup.first.id);
    await keptThenSaved(setup, [() => press(true), () => press(true)]);
    await waitFor(() => {
      expect(late.map(undoable)).toEqual([1, 0]);
    });
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toEqual([25000, 25000, 25000]);
  });

  it('Pay all due twice pays once and hears of the one held back', async () => {
    const setup = await setUp();
    const step = loanStepOf(setup.first, TODAY, null);
    if (step === null) throw new Error('fixture');
    let heldBack = 0;
    const loans = {
      steps: [step],
      today: TODAY,
      scope: { kind: 'all' },
      dueBy: TODAY,
      originalDay: false,
      eligible: () => true,
      onHeldBack: () => {
        heldBack += 1;
      },
    } as const;
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(setup.database) });
    const press = () => result.current.mutateAsync({ plans: [], fields: ['status'], loans });
    await keptThenSaved(setup, [press, press]);
    await waitFor(() => {
      expect(heldBack).toBe(1);
    });
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toHaveLength(3);
  });

  it('three Record payments are all recorded, each on its own Installment', async () => {
    const setup = await setUp();
    const { press, late } = payer(setup.database, setup.first.id);
    const one = () => press(false);
    await keptThenSaved(setup, [one, one, one]);
    await waitFor(() => {
      expect(late.map(undoable)).toEqual([1, 1, 1]);
    });
    expect(await setup.payments()).toEqual([25000, 25000, 25000]);
    expect(await setup.waiting()).toEqual([25000]);
  });

  it('Record payment with no Installment left is still recorded, as it is today', async () => {
    const setup = await setUp();
    await setup.db.transaction([
      {
        sql: `DELETE FROM entries WHERE status = 'scheduled' AND id <> ?`,
        params: [setup.first.id],
      },
    ]);
    const { press, late } = payer(setup.database, setup.first.id);
    await keptThenSaved(setup, [() => press(false, 10000), () => press(false, 5000)]);
    await waitFor(() => {
      expect(late.map(undoable)).toEqual([1, 1]);
    });
    expect(await setup.payments()).toEqual([5000, 10000]);
    expect(await setup.waiting()).toEqual([]);
  });

  it('Pay now, then Record payment: both count, on two Installments', async () => {
    const setup = await setUp();
    const { press, late } = payer(setup.database, setup.first.id);
    await keptThenSaved(setup, [() => press(true), () => press(false)]);
    await waitFor(() => {
      expect(late.map(undoable)).toEqual([1, 1]);
    });
    expect(await setup.payments()).toEqual([25000, 25000]);
    expect(await setup.waiting()).toEqual([25000, 25000]);
  });

  it('a Record payment the Loan no longer has room for is refused, and that is heard', async () => {
    const setup = await setUp();
    const { press, late } = payer(setup.database, setup.first.id);
    await keptThenSaved(setup, [() => press(false, 80000), () => press(false, 30000)]);
    await waitFor(() => {
      expect(late.map(undoable)).toEqual([1, 'above-remaining']);
    });
    expect(await setup.payments()).toEqual([80000]);
  });
});

describe('Two tabs, both planned before either writes', () => {
  it('Pay now in both pays once; Undo takes back only that payment', async () => {
    const setup = await setUp();
    const here = payer(setup.database, setup.first.id);
    const there = payer(await setup.tab(), setup.first.id);
    const [one, two] = await raced(
      setup,
      () => here.press(true, 20000),
      () => there.press(true, 10000),
    );
    expect([undoable(one), undoable(two)]).toEqual([1, 0]);
    expect(await setup.payments()).toEqual([20000]);
    // The shortfall moved once.
    expect(await setup.waiting()).toEqual([25000, 25000, 30000]);
    if (one.kind !== 'done') throw new Error('refused');
    await act(() => here.undo().mutateAsync(one.undo));
    expect(await setup.payments()).toEqual([]);
    expect(await setup.waiting()).toEqual([25000, 25000, 25000, 25000]);
  });

  it('Record payment in both records both, and Undo of the second leaves the first', async () => {
    const setup = await setUp();
    const here = payer(setup.database, setup.first.id);
    const there = payer(await setup.tab(), setup.first.id);
    const [one, two] = await raced(
      setup,
      () => here.press(false),
      () => there.press(false, 24000),
    );
    expect([undoable(one), undoable(two)]).toEqual([1, 1]);
    expect(await setup.payments()).toEqual([24000, 25000]);
    expect(await setup.waiting()).toEqual([25000, 26000]);
    if (two.kind !== 'done') throw new Error('refused');
    await act(() => there.undo().mutateAsync(two.undo));
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toEqual([25000, 25000, 25000]);
  });
});

describe('Auto-pay beside Pay now on the same Installment', () => {
  async function both() {
    const setup = await setUp();
    await setup.db.transaction([setAutoPaySettingStatement('upcoming', true, utcMillis(1))]);
    const { press } = payer(setup.database, setup.first.id);
    const { result } = renderHook(() => useAutoPayRun(), {
      wrapper: wrapperFor(await setup.tab()),
    });
    const auto = () => result.current.mutateAsync({ today: TODAY });
    return { setup, auto, press: () => press(true) };
  }

  it('Auto-pay first: the press writes nothing and has nothing to undo', async () => {
    const { setup, auto, press } = await both();
    const [run, pressed] = await raced(setup, auto, press);
    expect([run.paid, undoable(pressed)]).toEqual([1, 0]);
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toHaveLength(3);
  });

  it('the press first: Auto-pay writes nothing, counts nothing and says nothing', async () => {
    const { setup, auto, press } = await both();
    const said = toast.getHistory().length;
    const [pressed, run] = await raced(setup, press, auto);
    expect([undoable(pressed), run.paid]).toEqual([1, 0]);
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toHaveLength(3);
    expect(toast.getHistory()).toHaveLength(said);
  });
});
