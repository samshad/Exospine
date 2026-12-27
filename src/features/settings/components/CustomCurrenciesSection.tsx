import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { CurrencyCode } from '@/domain';
import { Pencil, Plus, Trash2 } from 'lucide-react';

export interface CustomCurrencyItem {
  readonly id: string;
  readonly code: CurrencyCode;
  readonly name: string;
  readonly symbol: string;
  readonly exponent: number;
}

/** Said in the dialog of a used currency, and in this section when its dialog is closed. */
export const LOCKED_IN_USE_TEXT =
  'Code and decimal places are locked while this currency is in use.';

export interface CustomCurrenciesSectionProps {
  readonly currencies: readonly CustomCurrencyItem[];
  readonly saving: boolean;
  /** A delete that failed, or an edit that was held back after its dialog closed. */
  readonly error: string | null;
  readonly onAdd: () => void;
  readonly onEdit: (currency: CustomCurrencyItem) => void;
  readonly onDelete: (id: string) => void;
}

/** Card listing saved Custom Currencies with Add, Edit, and Delete actions. */
export function CustomCurrenciesSection({
  currencies,
  saving,
  error,
  onAdd,
  onEdit,
  onDelete,
}: CustomCurrenciesSectionProps) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle>
          <h2>Custom Currencies</h2>
        </CardTitle>
        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onAdd}>
          <Plus className="mr-1.5 size-4 shrink-0" aria-hidden="true" />
          Add custom currency
        </Button>
      </CardHeader>

      <CardContent className="space-y-3">
        {error !== null && (
          <p role="alert" className="text-sm break-words text-destructive">
            {error}
          </p>
        )}

        {currencies.length === 0 ? (
          <p className="text-sm text-muted-foreground">No custom currencies yet.</p>
        ) : (
          <ul aria-label="Custom Currencies" className="divide-y rounded-md border">
            {currencies.map((currency) => (
              <li
                key={currency.id}
                className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-mono text-sm font-semibold">{currency.code}</span>
                    {currency.symbol !== '' && (
                      <span className="text-sm text-muted-foreground">{currency.symbol}</span>
                    )}
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {currency.exponent === 1
                        ? '1 decimal'
                        : `${String(currency.exponent)} decimals`}
                    </span>
                  </div>
                  {currency.name !== '' && (
                    <p className="min-w-0 text-sm break-words text-foreground">{currency.name}</p>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    aria-label={`Edit ${currency.code}`}
                    onClick={() => {
                      onEdit(currency);
                    }}
                  >
                    <Pencil className="mr-1.5 size-3.5 shrink-0" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    aria-label={`Delete ${currency.code}`}
                    onClick={() => {
                      onDelete(currency.id);
                    }}
                  >
                    <Trash2 className="mr-1.5 size-3.5 shrink-0" aria-hidden="true" />
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
