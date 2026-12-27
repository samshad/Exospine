import { useDeviceToday } from '@/components/domain';
import { usePageHistoryKey } from '@/shared/hooks/use-page-history-key';
import type { PageAddress } from '@/shared/lib/modal-route';
import { useLocation, useNavigate } from 'react-router';

import { type SessionStore, useHeldSession } from './use-held-session';

/**
 * What every report page starts from: today (follows midnight), the router, the page's history key and
 * query string, and the session part it keeps under that key (ADR 0018). Read-only behind a dialog.
 */
export function useReportPage<T>(store: SessionStore<T>, address?: PageAddress) {
  const today = useDeviceToday();
  const location = useLocation();
  const navigate = useNavigate();
  const { key, search, readOnly } = usePageHistoryKey(address);
  const { value: session, update } = useHeldSession(store, key, readOnly);
  return { today, location, navigate, search, readOnly, session, update };
}
