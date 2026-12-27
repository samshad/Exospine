import { MoneyAmount } from '@/components/domain';

import type { LoanTotalsLine } from '../model/loans-list';
import { NOTHING_OWED_TEXT, YOU_OWE_TEXT, YOURE_OWED_TEXT } from '../model/loan-text';

/** "You owe <amount> · You're owed <amount>" for each currency, or "Nothing owed either way". */
export function LoansTotalsCard({ lines }: { lines: readonly LoanTotalsLine[] }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border p-4">
      {lines.length === 0 && <p className="font-medium">{NOTHING_OWED_TEXT}</p>}
      {lines.map((line) => (
        <p key={line.currency}>
          {YOU_OWE_TEXT} <MoneyAmount value={line.owe} currency={line.currency} />
          {' · '}
          {YOURE_OWED_TEXT} <MoneyAmount value={line.owed} currency={line.currency} />
        </p>
      ))}
    </div>
  );
}
