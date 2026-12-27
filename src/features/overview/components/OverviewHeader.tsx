import { Button } from '@/components/ui/button';
import { newEntryPath } from '@/shared/lib/new-entry-address';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

/** Date and zone, title, optional scope line, and the "+ New Entry" button. */
export function OverviewHeader({
  dateText,
  scopeLine,
}: {
  dateText: string;
  scopeLine: string | null;
}) {
  const location = useLocation();
  return (
    <div className="grid grid-cols-1 gap-x-3 gap-y-1 min-[600px]:grid-cols-[1fr_auto]">
      <p className="text-xs font-medium tracking-wide text-muted-foreground">{dateText}</p>
      <h1 className="text-[26px] leading-tight font-semibold min-[600px]:col-span-2 min-[600px]:row-start-2 min-[600px]:text-[34px]">
        Your Money Overview
      </h1>
      {scopeLine !== null && (
        <p className="text-sm wrap-anywhere text-muted-foreground min-[600px]:col-span-2 min-[600px]:row-start-3">
          {scopeLine}
        </p>
      )}
      <div className="mt-2 justify-self-start min-[600px]:col-start-2 min-[600px]:row-start-1 min-[600px]:mt-0 min-[600px]:justify-self-end">
        <Button asChild>
          <Link to={newEntryPath()} state={modalState(location)}>
            + New Entry
          </Link>
        </Button>
      </div>
    </div>
  );
}
