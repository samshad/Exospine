import { MoneyAmount } from '@/components/domain';
import {
  type AccountPeriodTotals,
  type CurrencyCode,
  EXPENSE_TEXT,
  INCOME_TEXT,
  negateTotal,
  NET_TEXT,
} from '@/domain';
import { BALANCE_CORRECTIONS_TEXT } from '@/shared/lib/correction-text';

function Box({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-1 rounded-lg border p-3">{children}</div>;
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold">{children}</dd>
    </>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Box>
      <Figure label={label}>{children}</Figure>
    </Box>
  );
}

/** Income, Expense and Net for the period, with Balance Corrections and tax kept apart. */
export function AccountTotals({
  totals,
  currency,
}: {
  totals: AccountPeriodTotals;
  currency: CurrencyCode;
}) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Stat label={INCOME_TEXT}>
        <MoneyAmount value={totals.income} currency={currency} />
      </Stat>
      <Stat label={EXPENSE_TEXT}>
        <MoneyAmount value={negateTotal(totals.expense)} currency={currency} />
      </Stat>
      <Stat label={NET_TEXT}>
        <MoneyAmount value={totals.net} currency={currency} />
      </Stat>
      <Stat label={BALANCE_CORRECTIONS_TEXT}>
        <span className="text-base font-medium">
          In <MoneyAmount value={totals.correctionsIn} currency={currency} /> · Out{' '}
          <MoneyAmount value={negateTotal(totals.correctionsOut)} currency={currency} />
        </span>
      </Stat>
      {totals.tax !== undefined && (
        <Box>
          {totals.tax.map((part) => (
            <Figure key={part.label} label={part.label}>
              <MoneyAmount
                value={part.spending ? negateTotal(part.value) : part.value}
                currency={currency}
              />
            </Figure>
          ))}
        </Box>
      )}
    </dl>
  );
}
