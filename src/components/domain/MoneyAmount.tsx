import { isTooLarge, type CurrencyCode, type TotalAmount } from '@/domain';
import { cn } from 'cn';

import { useFormatting } from './formatting-context';
import { TOO_LARGE_TEXT, totalAmountText } from './too-large';

interface MoneyAmountProps {
  /** Signed Minor Units: negative is an Outflow, positive an Inflow. */
  value: TotalAmount;
  currency: CurrencyCode;
  plusSign?: boolean;
  /** Summary/KPI only: uses compact short numbers when enabled in FormattingSettings. */
  compact?: boolean;
  className?: string;
}

/** An amount with its sign, symbol and code; Inflow in the primary colour. A too-large total reads Too large to show. */
export function MoneyAmount({ value, currency, plusSign, compact, className }: MoneyAmountProps) {
  const { settings, findCurrency } = useFormatting();
  if (isTooLarge(value)) {
    return <span className={cn('text-muted-foreground', className)}>{TOO_LARGE_TEXT}</span>;
  }
  return (
    <span className={cn(value > 0 ? 'text-primary' : 'text-foreground', className)}>
      {totalAmountText(value, findCurrency(currency), {
        plusSign: plusSign === true,
        settings,
        compact,
      })}
    </span>
  );
}
