import { LoadError } from '@/components/domain';
import { ENTRIES_LOAD_FAILED_TEXT } from '@/shared/lib/load-texts';
import { SUBSCRIPTIONS_PATH } from '@/shared/lib/new-entry-address';
import { Link } from 'react-router';

import { RECURRING_BURN_TEXT, type RecurringBurnState } from '../model/recurring-burn';

/**
 * The Overview Repeating costs card: a named region that is one link to Subscriptions, one line
 * per currency. Nothing while loading or with no cost (D3); a failed read shows its own error
 * and Retry in every mode, the welcome card's too (rule 8 over rule 7).
 */
export function RecurringBurnView({ state }: { state: RecurringBurnState }) {
  if (state.status === 'error') {
    return <LoadError message={ENTRIES_LOAD_FAILED_TEXT} onRetry={state.retry} />;
  }
  if (state.status !== 'ready' || state.lines.length === 0) return null;
  return (
    <section aria-label={RECURRING_BURN_TEXT} className="rounded-lg border">
      <Link
        to={SUBSCRIPTIONS_PATH}
        className="flex flex-col gap-3 rounded-lg p-4 hover:bg-muted/50 focus-visible:outline-2"
      >
        <h2 className="text-lg font-semibold">{RECURRING_BURN_TEXT}</h2>
        <ul className="flex flex-col gap-1 text-sm">
          {state.lines.map((line) => (
            <li key={line.currency} className="break-words">
              <span className="whitespace-nowrap">{line.monthly}</span>
              {' · '}
              <span className="whitespace-nowrap">{line.next12}</span>
            </li>
          ))}
        </ul>
      </Link>
    </section>
  );
}
