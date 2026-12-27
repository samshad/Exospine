import { Button } from '@/components/ui/button';
import type { CurrencyCode } from '@/domain';

interface CurrencyChipsProps {
  currencies: readonly CurrencyCode[];
  selected: CurrencyCode | null;
  onTap: (code: CurrencyCode) => void;
  onShowAll: () => void;
}

/** One chip per currency in scope; shown only when there are two or more. */
export function CurrencyChips({ currencies, selected, onTap, onShowAll }: CurrencyChipsProps) {
  if (currencies.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {currencies.map((code) => (
        <Button
          key={code}
          type="button"
          size="sm"
          variant={code === selected ? 'default' : 'outline'}
          aria-pressed={code === selected}
          onClick={() => {
            onTap(code);
          }}
        >
          {code}
        </Button>
      ))}
      {selected !== null && (
        <>
          <p className="text-sm text-muted-foreground">Showing {selected} accounts.</p>
          <Button type="button" size="sm" variant="ghost" onClick={onShowAll}>
            Show all currencies
          </Button>
        </>
      )}
    </div>
  );
}
