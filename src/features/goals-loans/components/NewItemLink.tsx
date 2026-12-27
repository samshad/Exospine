import { Button } from '@/components/ui/button';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

/** The "New …" button of an empty list: a link that opens the editor over the current page. */
export function NewItemLink({ to, text }: { to: string; text: string }) {
  const location = useLocation();
  return (
    <Button asChild>
      <Link to={to} state={modalState(location)}>
        {text}
      </Link>
    </Button>
  );
}
