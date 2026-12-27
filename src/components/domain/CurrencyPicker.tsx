import { type CurrencyCode, type CurrencyInfo } from '@/domain';
import { useId, useMemo, useState } from 'react';

import { Input } from '../ui/input';
import { useFormatting } from './formatting-context';

interface CurrencyPickerProps {
  /** The currencies on offer; the page decides which (ISO only for now). */
  currencies: readonly CurrencyInfo[];
  value: CurrencyCode | null;
  onChange: (code: CurrencyCode) => void;
}

/** A search box over a list of currencies; search matches code and name. */
export function CurrencyPicker({ currencies, value, onChange }: CurrencyPickerProps) {
  const [text, setText] = useState('');
  const groupName = useId();
  const { registry } = useFormatting();
  const shown = useMemo(() => {
    const matching = new Set(registry.search(text).map((currency) => currency.code));
    return currencies.filter((currency) => matching.has(currency.code));
  }, [currencies, registry, text]);

  return (
    <div className="space-y-2">
      <Input
        type="search"
        aria-label="Search currencies"
        placeholder="Search by code or name"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <fieldset className="max-h-64 overflow-y-auto rounded-md border">
        <legend className="sr-only">Currencies</legend>
        {shown.map((currency) => (
          <label
            key={currency.code}
            className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-accent has-checked:bg-accent has-checked:font-semibold has-focus-visible:ring-2 has-focus-visible:ring-ring"
          >
            <input
              type="radio"
              name={groupName}
              className="sr-only"
              checked={currency.code === value}
              onChange={() => {
                onChange(currency.code);
              }}
            />
            <span className="w-12 shrink-0 font-mono">{currency.code}</span>
            <span>{currency.name}</span>
          </label>
        ))}
      </fieldset>
      {shown.length === 0 && <p className="text-sm text-muted-foreground">No currency matches.</p>}
    </div>
  );
}
