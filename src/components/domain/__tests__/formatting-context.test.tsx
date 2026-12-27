import {
  buildCurrencyRegistry,
  type CurrencyInfo,
  type CustomCurrency,
  DEFAULT_FORMATTING_SETTINGS,
  entryDefaults,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AmountInput } from '../AmountInput';
import { CurrencyPicker } from '../CurrencyPicker';
import { EntryRow } from '../EntryRow';
import { FormattingContext, type FormattingContextValue } from '../formatting-context';
import { MoneyAmount } from '../MoneyAmount';

const CUSTOM_XYZ: CustomCurrency = {
  code: 'XYZ',
  name: 'Example Coin',
  exponent: 2,
  symbol: 'X',
};

function makeContext(overrides: Partial<FormattingContextValue> = {}): FormattingContextValue {
  const registryResult = buildCurrencyRegistry([CUSTOM_XYZ]);
  if (!registryResult.ok) throw new Error(registryResult.error);
  const registry = registryResult.value;
  return {
    settings: DEFAULT_FORMATTING_SETTINGS,
    marks: { decimal: '.', thousands: ',' },
    olderMarks: { decimal: '.', thousands: ',' },
    ready: true,
    currencies: registry.all(),
    registry,
    findCurrency: (code) => {
      const found = registry.find(code);
      if (!found.ok) throw new Error(found.error);
      return found.value;
    },
    ...overrides,
  };
}

describe('FormattingContext and shared domain UI', () => {
  it('AmountInput uses active NumberMarks from FormattingContext and allows marks override', () => {
    const ctx = makeContext({
      settings: {
        ...DEFAULT_FORMATTING_SETTINGS,
        customNumberFormat: true,
        thousandsSeparator: '.',
        decimalSeparator: ',',
      },
      marks: { decimal: ',', thousands: '.' },
    });
    const usd = ctx.findCurrency('USD' as CurrencyInfo['code']);

    const { rerender } = render(
      <FormattingContext.Provider value={ctx}>
        <AmountInput id="amt" value="1.234,50 + 0,50" onChange={vi.fn()} currency={usd} />
      </FormattingContext.Provider>,
    );

    expect(screen.getByText('Use , for decimals')).toBeInTheDocument();
    expect(screen.getByText('= 1235,00')).toBeInTheDocument();

    rerender(
      <FormattingContext.Provider value={ctx}>
        <AmountInput
          id="amt"
          value="10.50 + 0.50"
          onChange={vi.fn()}
          currency={usd}
          marks={{ decimal: '.', thousands: ',' }}
        />
      </FormattingContext.Provider>,
    );

    expect(screen.getByText('Use . for decimals')).toBeInTheDocument();
    expect(screen.getByText('= 11.00')).toBeInTheDocument();
  });

  it('AmountInput shows no decimals hint for a currency with no decimals', () => {
    const ctx = makeContext();
    const jpy = ctx.findCurrency('JPY' as CurrencyInfo['code']);
    const usd = ctx.findCurrency('USD' as CurrencyInfo['code']);

    const { rerender } = render(
      <FormattingContext.Provider value={ctx}>
        <AmountInput id="amt" value="100" onChange={vi.fn()} currency={jpy} />
      </FormattingContext.Provider>,
    );

    expect(screen.queryByText(/for decimals/)).not.toBeInTheDocument();
    expect(screen.getByRole('textbox')).not.toHaveAttribute('aria-describedby');

    rerender(
      <FormattingContext.Provider value={ctx}>
        <AmountInput id="amt" value="100" onChange={vi.fn()} currency={usd} />
      </FormattingContext.Provider>,
    );

    expect(screen.getByText('Use . for decimals')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-describedby', 'amt-hint');
  });

  it('MoneyAmount formats with Symbol After, custom separators, custom currencies, and KPI-only compact', () => {
    const ctx = makeContext({
      settings: {
        ...DEFAULT_FORMATTING_SETTINGS,
        customNumberFormat: true,
        thousandsSeparator: ' ',
        decimalSeparator: ',',
        symbolFirst: false,
        shortNumbers: 'compact',
      },
      marks: { decimal: ',', thousands: ' ' },
    });

    render(
      <FormattingContext.Provider value={ctx}>
        <div>
          <span data-testid="full">
            <MoneyAmount value={-125000} currency={'XYZ' as CurrencyInfo['code']} />
          </span>
          <span data-testid="compact">
            <MoneyAmount value={150000} currency={'USD' as CurrencyInfo['code']} compact />
          </span>
        </div>
      </FormattingContext.Provider>,
    );

    expect(screen.getByTestId('full')).toHaveTextContent('−1 250,00 X XYZ');
    expect(screen.getByTestId('compact')).toHaveTextContent('1,5K $ USD');
  });

  it('CurrencyPicker searches and selects custom currencies from FormattingContext', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const ctx = makeContext();

    render(
      <FormattingContext.Provider value={ctx}>
        <CurrencyPicker currencies={ctx.currencies} value={null} onChange={onChange} />
      </FormattingContext.Provider>,
    );

    await user.type(screen.getByRole('searchbox', { name: 'Search currencies' }), 'XYZ');
    const option = screen.getByRole('radio', { name: /XYZ/ });
    await user.click(option);
    expect(onChange).toHaveBeenCalledWith('XYZ');
  });

  it('EntryRow formats transfer and equivalent amounts with FormattingContext', () => {
    const ctx = makeContext({
      settings: {
        ...DEFAULT_FORMATTING_SETTINGS,
        symbolFirst: false,
      },
    });

    render(
      <FormattingContext.Provider value={ctx}>
        <EntryRow
          entry={{
            ...entryDefaults(utcMillis(0)),
            id: 'e1' as never,
            accountId: 'a1' as never,
            bookId: 'home' as never,
            categoryId: null,
            subcategoryId: null,
            title: 'Transfer note',
            amount: 2500 as MinorUnits,
            currency: 'XYZ' as CurrencyInfo['code'],
            direction: 'outflow',
            kind: 'transfer',
            status: 'posted',
            occurredOn: '2026-01-10' as never,
            equivalentAmount: 5000 as MinorUnits,
            equivalentCurrency: 'USD' as CurrencyInfo['code'],
            transferGroup: 'g1',
            note: '',
          }}
          accountName="Coin"
          categoryName={null}
          books={[]}
          onOpen={vi.fn()}
          pair={{ fromName: 'Coin', toName: 'Vault' }}
        />
      </FormattingContext.Provider>,
    );

    expect(screen.getByText('25.00 X XYZ')).toBeInTheDocument();
    expect(screen.getByText('50.00 $ USD')).toBeInTheDocument();
  });
});
