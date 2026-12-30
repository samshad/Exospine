import { useSyncStatus } from '@/db';
import { SyncNoticeSlot } from '@/features/sync';
import { Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { useSavedReload } from '../update/use-saved-reload';

const DATA_BACKUP_PATH = '/settings/data-backup';

/** The first Sync notice, on every page but Data & Backup, which pins them all. */
export function SyncBanner() {
  const { ready, notices } = useSyncStatus();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { busy, reload } = useSavedReload();
  const notice = notices.find(({ kind }) => kind !== 'safety-saved');
  if (!ready || !notice || pathname === DATA_BACKUP_PATH) return null;
  return (
    <div role="status">
      <Suspense fallback={null}>
        <SyncNoticeSlot
          key={notice.kind}
          notice={notice}
          onAnswer={() => {
            // Until the answer boxes are here, Data & Backup is where the question is pinned.
            void navigate(DATA_BACKUP_PATH);
          }}
          reload={{ busy, run: reload }}
        />
      </Suspense>
    </div>
  );
}
