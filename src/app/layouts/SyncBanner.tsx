import { useSyncStatus } from '@/db';
import type { SyncNotice } from '@/domain/sync/status';
import { isQuestion, type SyncQuestion, SyncNoticeSlot, SyncQuestionSlot } from '@/features/sync';
import { Suspense, useContext, useState } from 'react';
import {
  NavigationType,
  UNSAFE_DataRouterContext,
  useLocation,
  useNavigate,
  useNavigationType,
} from 'react-router';

import { useSavedReload } from '../update/use-saved-reload';

const DATA_BACKUP_PATH = '/settings/data-backup';

/** The first Sync notice, on every page but Data & Backup, which pins them all. */
export function SyncBanner() {
  const { ready, notices } = useSyncStatus();
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const move = useNavigationType();
  // The router holds a new location while the old page still shows; only its state tells.
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  const { busy, reload } = useSavedReload();
  const [asked, setAsked] = useState<{
    notice: SyncQuestion;
    press: number;
    from: string;
    to: string;
  } | null>(null);
  // The box belongs to the page of the press (`from`) and to the one then on its way (`to`). Once
  // that shows, only a replace of it (the Reports door) keeps the box. Back or any other move closes
  // it, as it closes a page's boxes; it answers nothing.
  if (asked) {
    const arrived = asked.from === asked.to;
    if (key !== asked.from && key !== asked.to) {
      const replaced = arrived && move === NavigationType.Replace;
      setAsked(replaced ? { ...asked, from: key, to: key } : null);
    } else if (key === asked.to && !arrived) {
      setAsked({ ...asked, from: key });
    }
  }
  if (!ready) return null;
  const notice =
    pathname === DATA_BACKUP_PATH ? undefined : notices.find(({ kind }) => kind !== 'safety-saved');
  const answer = (question: SyncNotice) => {
    if (!isQuestion(question)) return;
    const to = router?.state.location.key ?? key;
    setAsked((last) => ({ notice: question, press: (last?.press ?? 0) + 1, from: key, to }));
  };
  return (
    <>
      {notice && (
        <div role="status">
          <Suspense fallback={null}>
            <SyncNoticeSlot
              key={notice.kind}
              notice={notice}
              onAnswer={answer}
              reload={{ busy, run: reload }}
            />
          </Suspense>
        </div>
      )}
      {asked && (
        <Suspense fallback={null}>
          <SyncQuestionSlot
            key={asked.press}
            notice={asked.notice}
            openClearDevice={() => {
              void navigate(DATA_BACKUP_PATH, { state: { openClearDevice: true } });
            }}
          />
        </Suspense>
      )}
    </>
  );
}
