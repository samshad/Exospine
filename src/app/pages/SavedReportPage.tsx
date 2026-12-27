import { SavedReport } from '@/features/reports';
import type { PageAddress } from '@/shared/lib/modal-route';
import { Suspense } from 'react';
import { useParams } from 'react-router';

import { useBookScopeStore } from '../state/book-scope-store';

/**
 * `/reports/custom/:savedReportId`: a Saved Report, loaded lazily. It keeps its own Books whatever the
 * top bar's Book says (the scope only serves "Clear all"). Behind an editor dialog it gets that page's
 * `address` and the id that address names. Written out rather than through `followingBookScope`, whose
 * page takes no props besides `scope`.
 */
export function SavedReportPage({
  savedReportId,
  address,
}: {
  savedReportId?: string;
  address?: PageAddress | undefined;
}) {
  const params = useParams();
  const scope = useBookScopeStore((state) => state.scope);
  return (
    <Suspense fallback={null}>
      <SavedReport
        scope={scope}
        savedReportId={savedReportId ?? params.savedReportId ?? ''}
        address={address}
      />
    </Suspense>
  );
}
