import type { BookScope } from '@/domain';
import type { PageAddress } from '@/shared/lib/modal-route';

import { CustomReportView } from './components/CustomReportView';
import { useCustomReport } from './hooks/use-custom-report';

/**
 * The Custom Report screen: one unsaved report on its own page. A new one starts from the top bar's
 * Book; behind an Entry editor (`address` given) it only reads.
 */
export function CustomReport({ scope, address }: { scope: BookScope; address?: PageAddress }) {
  const { ready, data } = useCustomReport(scope, address);
  return ready ? <CustomReportView data={data} /> : null;
}
