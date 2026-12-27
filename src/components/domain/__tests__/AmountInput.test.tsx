import {
  buildCurrencyRegistry,
  type CurrencyCode,
  type CurrencyInfo,
  evaluateAmountExpression,
  type NumberMarks,
} from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { AmountInput } from '../AmountInput';

const registry = buildCurrencyRegistry([]);
if (!registry.ok) throw new Error(registry.error);
const found = registry.value.find('CAD' as CurrencyCode);
if (!found.ok) throw new Error(found.error);
const CAD: CurrencyInfo = found.value;
const EURO_MARKS: NumberMarks = { decimal: ',', thousands: '.' };

function Field({ marks }: { marks?: NumberMarks }) {
  const [value, setValue] = useState('');
  return (
    <AmountInput
      id="a"
      value={value}
      onChange={setValue}
      currency={CAD}
      {...(marks === undefined ? {} : { marks })}
    />
  );
}

async function typed(text: string, marks?: NumberMarks) {
  const user = userEvent.setup();
  render(<Field {...(marks === undefined ? {} : { marks })} />);
  const input = screen.getByLabelText('Amount');
  await user.type(input, text);
  return input;
}

describe('AmountInput keeps only what an amount can hold', () => {
  it('drops letters as they are typed', async () => {
    expect(await typed('ab0012.555q')).toHaveValue('0012.555');
  });

  it('refuses a paste with an unknown word, and keeps it in sight', async () => {
    const user = userEvent.setup();
    render(<Field />);
    const input = screen.getByLabelText('Amount');
    await user.click(input);
    await user.paste('CAD 1,200.50 total');
    expect(input).toHaveValue('CAD 1,200.50 total');
    expect(evaluateAmountExpression('CAD 1,200.50 total', CAD).ok).toBe(false);
  });

  it('keeps the calculator input the Entry editor allows (03 amount field)', async () => {
    expect(await typed('-(12.50+3.20)x2/4\u00f7\u00d7')).toHaveValue(
      '-(12.50+3.20)x2/4\u00f7\u00d7',
    );
  });

  it('follows the decimal and thousands marks of the setting', async () => {
    expect(await typed('1.200,5z', EURO_MARKS)).toHaveValue('1.200,5');
  });
});
