import type { BookScope, FilingSlot } from '@/domain';
import type { PageAddress } from '@/shared/lib/modal-route';
import type { ReactNode } from 'react';

import { TaxReportView } from './components/TaxReportView';
import { useTaxReport } from './hooks/use-tax-report';

/** The Tax tab's panel. */
export function TaxReport({
  scope,
  address,
  filingSection,
}: {
  scope: BookScope;
  address?: PageAddress;
  filingSection?: ((slot: FilingSlot) => ReactNode) | undefined;
}) {
  return <TaxReportView data={useTaxReport(scope, address)} filingSection={filingSection} />;
}
