import {
  amountFieldText,
  amountMessage,
  type CurrencyCode,
  currencyInfoFor,
  evaluateAmountExpression,
  type NumberMarks,
} from '@/domain';
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { AmountInput } from '../AmountInput';

const MARKS: NumberMarks = { decimal: '.', thousands: ',' };
const USD = currencyInfoFor('USD' as CurrencyCode);

function Field({ start }: { start: string }) {
  const [value, setValue] = useState(start);
  return <AmountInput id="a" value={value} onChange={setValue} currency={USD} marks={MARKS} />;
}

const input = () => screen.getByLabelText<HTMLInputElement>('Amount');

function read() {
  const r = evaluateAmountExpression(input().value, USD, MARKS);
  return r.ok ? r.value.amount : r.error;
}

/** One change of the whole text, as the browser reports it. */
function change(text: string, inputType: string) {
  const event = createEvent.input(input(), { target: { value: text }, inputType });
  fireEvent(input(), event);
}

afterEach(cleanup);

describe('AmountInput, a paste into a filled field', () => {
  it.each([
    // [held, from, to, pasted, amount]
    ['12.50', 5, 5, '+$3 USD', 1550],
    ['12.50', 0, 5, '$3.20 USD', 320],
    ['12.50', 0, 2, '7', 750],
    ['12.50', 2, 2, '$5', 'not-a-number'],
    ['12.50', 5, 5, '3.20', 'not-a-number'],
    ['1200', 1, 1, ',5', 'not-a-number'],
  ])('%s, from %i to %i: %s', async (held, from, to, text, result) => {
    const user = userEvent.setup();
    render(<Field start={held} />);
    input().focus();
    input().setSelectionRange(from, to);
    await user.paste(text);
    expect(read()).toBe(result);
  });

  it.each(['insertFromPaste', 'insertFromDrop'])('knows a text one key apart by %s', (type) => {
    render(<Field start="1.50" />);
    change('1,50', type);
    expect(read()).toBe('not-a-number');
  });
});

/** The field with the message its editors show for what it holds. */
function CheckedField() {
  const [value, setValue] = useState('');
  const result = evaluateAmountExpression(value, USD, MARKS);
  return (
    <AmountInput
      id="a"
      value={value}
      onChange={setValue}
      currency={USD}
      marks={MARKS}
      {...(result.ok || value === '' ? {} : { error: amountMessage(result.error, USD, MARKS) })}
    />
  );
}

describe('AmountInput, a pasted amount in brackets', () => {
  it('says the same as for a minus amount', async () => {
    const user = userEvent.setup();
    render(<CheckedField />);
    input().focus();
    await user.paste('(12.34)');
    expect(input()).toHaveValue('(12.34)');
    expect(screen.getByText('Enter an amount above zero')).toBeVisible();
  });
});

describe('AmountInput, a refused paste', () => {
  it('stays whole, and reads as normal once the word is deleted key by key', async () => {
    const user = userEvent.setup();
    render(<Field start="" />);
    input().focus();
    await user.paste('12.50 dollars');
    for (const left of [
      '12.50 dollars',
      '12.50 dollar',
      '12.50 dolla',
      '12.50 doll',
      '12.50 dol',
    ]) {
      expect(input()).toHaveValue(left);
      expect(read()).toBe('not-a-number');
      await user.keyboard('{Backspace}');
    }
    await user.keyboard('{Backspace}{Backspace}');
    expect(read()).toBe(1250);
    await user.keyboard('{Backspace}5');
    expect(input()).toHaveValue('12.55');
  });
});

describe('AmountInput, the cursor when the field rewrites the text', () => {
  it.each([
    ['12,50', '12.50'],
    ['$12,50', '12.50'],
    ['12,50 USD', '12.50'],
    ['1,5 USD', '1.5'],
    ['1,5 \u20ac', '1.5'],
    ['12,5 kr.', '12.5'],
    ['USD 1,5 $', '1.5'],
    ['100 + 12,50 USD', '100 + 12.50'],
  ])('stays where the comma of %s was deleted, so a dot goes in its place', async (text, held) => {
    const user = userEvent.setup();
    render(<Field start="" />);
    input().focus();
    await user.paste(text);
    const afterComma = input().value.indexOf(',') + 1;
    input().setSelectionRange(afterComma, afterComma);
    await user.keyboard('{Backspace}.');
    expect(input()).toHaveValue(held);
  });

  it('stays in a refused text that gets an invisible mark in front', async () => {
    const user = userEvent.setup();
    render(<Field start="12.50" />);
    input().focus();
    input().setSelectionRange(2, 3);
    await user.paste(',');
    await user.keyboard('{Backspace}.');
    expect(input()).toHaveValue('12.50');
  });

  it('stays behind an amount pasted into the middle of a sum', async () => {
    const user = userEvent.setup();
    render(<Field start="100+20" />);
    input().focus();
    input().setSelectionRange(4, 4);
    await user.paste('$3.50+');
    await user.keyboard('1');
    expect(input()).toHaveValue('100+3.50+120');
  });
});

describe('AmountInput, a change that is no paste', () => {
  it('drops an emoji typed as one key, which is two code units', () => {
    render(<Field start="15.50" />);
    change('15\u{1F600}.50', 'insertText');
    expect(input()).toHaveValue('15.50');
    expect(amountFieldText('15\u{1F600}.50', '15.50', USD, MARKS)).toBe('15.50');
  });
});
