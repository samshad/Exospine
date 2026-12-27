import { ArchivedRowList, LoadError } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import type { TaxRatesSectionData } from '../model/tax-rate-list';
import {
  ADD_LABEL,
  EMPTY_TEXT,
  LIST_LABEL,
  LOAD_FAILED_LIST_TEXT,
} from '../model/tax-rate-messages';
import { TaxRateRow } from './TaxRateRow';

/** The Tax Rates list inside the Settings Tax card, with "Add Tax Rate" under it. */
export function TaxRatesView({ section }: { section: TaxRatesSectionData }) {
  const location = useLocation();
  const { live, archived } = section.list;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {section.status === 'error' && (
        <LoadError message={LOAD_FAILED_LIST_TEXT} onRetry={section.retry} />
      )}
      {section.status === 'ready' && (
        <>
          {live.length === 0 && archived.length === 0 && (
            <p className="text-sm text-muted-foreground">{EMPTY_TEXT}</p>
          )}
          {live.length > 0 && (
            <ul aria-label={LIST_LABEL} className="flex flex-col gap-1">
              {live.map((rate) => (
                <li key={rate.id}>
                  <TaxRateRow rate={rate} />
                </li>
              ))}
            </ul>
          )}
          <Button asChild variant="outline" className="self-start">
            <Link to="/settings/tax-rates/new" state={modalState(location)}>
              {ADD_LABEL}
            </Link>
          </Button>
          <ArchivedRowList items={archived} renderRow={(rate) => <TaxRateRow rate={rate} />} />
        </>
      )}
    </div>
  );
}
