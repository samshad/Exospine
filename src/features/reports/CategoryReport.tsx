import type { BookScope } from '@/domain';
import type { PageAddress } from '@/shared/lib/modal-route';

import { CategoryReportView } from './components/CategoryReportView';
import { useCategoryReport } from './hooks/use-category-report';

/**
 * The Category tab of the Reports hub. Behind an Entry editor (`address` given) it only reads.
 * `onTopBarScope` sets the top bar's Book when a person opens a Category's Entries (D7).
 */
export function CategoryReport({
  scope,
  address,
  onTopBarScope,
}: {
  scope: BookScope;
  address?: PageAddress;
  onTopBarScope?: ((scope: BookScope) => void) | undefined;
}) {
  return <CategoryReportView data={useCategoryReport(scope, address, onTopBarScope)} />;
}
