import { Button } from '@/components/ui/button';
import { modalState } from '@/shared/lib/modal-route';
import { newEntryPath } from '@/shared/lib/new-entry-address';
import { Link, useLocation } from 'react-router';

/** Welcome card for an empty Ledger: what to do first, with two ways to start. */
export function WelcomeCard() {
  const location = useLocation();
  return (
    <section
      aria-label="Welcome"
      className="flex flex-col gap-4 rounded-md border bg-card px-4 py-5 text-card-foreground"
    >
      <p className="text-sm">
        <strong className="font-semibold">Start with what you have.</strong> Add your bank and card
        Accounts with today&apos;s balance, then record what you spend.
      </p>
      <div className="flex flex-col gap-2 min-[600px]:flex-row">
        <Button asChild>
          <Link to="/accounts/new" state={modalState(location)}>
            Add an Account
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to={newEntryPath()} state={modalState(location)}>
            + New Entry
          </Link>
        </Button>
      </div>
    </section>
  );
}
