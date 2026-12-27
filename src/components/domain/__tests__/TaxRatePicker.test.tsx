import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  parseTaxRateId,
  taxRateFromThousandths,
  utcMillis,
  type NumberMarks,
  type TaxPick,
  type TaxRateRecord,
} from '@/domain';

import { TaxRatePicker } from '../TaxRatePicker';

const POINT: NumberMarks = { decimal: '.', thousands: ',' };

function rate(id: string, label: string, thousandths: number, isArchived = false): TaxRateRecord {
  const parsedId = parseTaxRateId(id);
  const parsedRate = taxRateFromThousandths(thousandths);
  if (!parsedId.ok || !parsedRate.ok) throw new Error('bad fixture');
  return {
    id: parsedId.value,
    name: label,
    label,
    rate: parsedRate.value,
    isDefault: false,
    isArchived,
    sortOrder: 0,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
  };
}

const HST = rate('hst', 'HST', 14_000);
const GST = rate('gst', 'GST', 5000);

function setup(pick: TaxPick, rates = [HST, GST], onPick = vi.fn()) {
  render(
    <>
      <span id="tax-label">Tax</span>
      <TaxRatePicker
        labelledBy="tax-label"
        rates={rates}
        pick={pick}
        marks={POINT}
        onPick={onPick}
      />
    </>,
  );
  return onPick;
}

describe('TaxRatePicker', () => {
  it('is a group named by labelledBy that wraps its chips', () => {
    setup({ kind: 'none' });
    const group = screen.getByRole('group', { name: 'Tax' });
    expect(group).toHaveClass('flex-wrap');
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'GST 5%',
      'HST 14%',
      'No tax',
      'Custom %',
    ]);
  });

  it('presses exactly one chip', () => {
    setup({ kind: 'none' });
    const pressed = screen.getAllByRole('button').filter((b) => b.ariaPressed === 'true');
    expect(pressed.map((b) => b.textContent)).toEqual(['No tax']);
  });

  it('presses no chip for a hand-only pick', () => {
    setup({ kind: 'hand-only' });
    const pressed = screen.getAllByRole('button').filter((b) => b.ariaPressed === 'true');
    expect(pressed).toEqual([]);
  });

  it('hands back the tapped chip pick', async () => {
    const user = userEvent.setup();
    const onPick = setup({ kind: 'none' });
    await user.click(screen.getByRole('button', { name: 'HST 14%' }));
    expect(onPick).toHaveBeenCalledWith({
      kind: 'rate',
      rate: { rateId: HST.id, label: 'HST', rate: HST.rate },
    });
    await user.click(screen.getByRole('button', { name: 'Custom %' }));
    expect(onPick).toHaveBeenLastCalledWith({ kind: 'custom', rateText: '' });
  });

  it('does not hand back the chip that is already pressed', async () => {
    const user = userEvent.setup();
    const onPick = setup({ kind: 'none' });
    await user.click(screen.getByRole('button', { name: 'No tax' }));
    expect(onPick).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'GST 5%' }));
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it('shows the Entry snapshot chip first and no archived live rate', () => {
    const old = rate('old', 'OLD', 13_000, true);
    setup({ kind: 'rate', rate: { rateId: old.id, label: 'OLD', rate: old.rate } }, [HST, old]);
    const chips = screen.getAllByRole('button');
    expect(chips.map((b) => b.textContent)).toEqual(['OLD 13%', 'HST 14%', 'No tax', 'Custom %']);
    expect(chips[0]).toHaveAttribute('aria-pressed', 'true');
  });
});
