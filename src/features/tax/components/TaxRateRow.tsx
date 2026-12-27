import { Badge } from '@/components/ui/badge';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import type { TaxRateRowData } from '../model/tax-rate-list';
import { DEFAULT_BADGE } from '../model/tax-rate-messages';

/** One Tax Rate: "HST 14%", its Name under it and a Default badge; a link to its editor. */
export function TaxRateRow({ rate }: { rate: TaxRateRowData }) {
  const location = useLocation();
  return (
    <Link
      to={`/settings/tax-rates/${rate.id}`}
      state={modalState(location)}
      className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-3 py-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="min-w-0">
        <span className="block font-medium break-words">{rate.display}</span>
        <span className="block text-sm break-words text-muted-foreground">{rate.name}</span>
      </span>
      {rate.isDefault && <Badge variant="secondary">{DEFAULT_BADGE}</Badge>}
    </Link>
  );
}
