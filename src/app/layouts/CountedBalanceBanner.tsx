import { Button } from '@/components/ui/button';

import {
  type CountedStripRow,
  useCountedBalanceBanner,
  useCountedStrip,
} from './use-counted-balance-banner';

function CountedStrip(row: CountedStripRow) {
  const { text, busy, error, keep, useNew } = useCountedStrip(row);
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-muted px-4 py-2 text-sm"
    >
      <span className="min-w-0 break-words">{text}</span>
      <span className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={keep}>
          Keep balance
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={useNew}>
          Use new balance
        </Button>
      </span>
      {error !== null && (
        <span role="alert" className="basis-full text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}

/**
 * Shown on every page while a change before a counted day has moved that day's balance (#702).
 * One question at a time, by Account order; the next comes when it is answered.
 */
export function CountedBalanceBanner() {
  const [first] = useCountedBalanceBanner();
  return first ? <CountedStrip key={first.account.id} {...first} /> : null;
}
