import type { SyncNotice } from '@/domain/sync/status';
import { guardSecondPress } from '@/shared/lib/second-press';
import { Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { DeviceNameForm } from './components/DeviceNameForm';
import { SignInSection } from './components/SignInSection';
import { SignOutDialog } from './components/SignOutDialog';
import { SyncStatusLines } from './components/SyncStatusLines';
import { useDeviceNameField } from './hooks/use-device-name-field';
import type { NoticeHandlers } from './hooks/use-notice-buttons';
import { useSyncSection } from './hooks/use-sync-section';
import { isQuestion, type SyncQuestion } from './model/question-view';
import { PinnedNoticesSlot } from './PinnedNoticesSlot';
import { SyncQuestionSlot } from './SyncQuestionSlot';

export interface SignInPageSlotProps {
  /** Opens the page's own Clear This Device box. */
  readonly openClearDevice: () => void;
  /** The app's Reload, for a notice that asks for one. */
  readonly reload: NoticeHandlers['reload'];
}

/** The Google Sync section of Data & Backup, with its sign-out box. */
export function SignInPageSlot({ openClearDevice, reload }: SignInPageSlotProps) {
  const { status, view, line, named, onSignIn, onSignOut } = useSyncSection();
  const deviceName = useDeviceNameField();
  const [confirming, setConfirming] = useState(false);
  const [asked, setAsked] = useState<{ notice: SyncQuestion; press: number } | null>(null);
  // The banner's question box sends "Clear This Device" here, to the page's own box.
  const location = useLocation();
  const navigate = useNavigate();
  const clearAsked =
    (location.state as { openClearDevice?: boolean } | null)?.openClearDevice === true;
  useEffect(() => {
    if (!clearAsked) return;
    // Forgotten at once, so that a Reload or Back does not open the box again.
    void navigate(location.pathname, { replace: true, state: null });
    openClearDevice();
  }, [clearAsked, location.pathname, navigate, openClearDevice]);
  if (view === null) return null;

  const answer = (notice: SyncNotice) => {
    if (!isQuestion(notice)) return;
    setAsked((last) => ({ notice, press: (last?.press ?? 0) + 1 }));
  };

  return (
    <>
      <SignInSection
        view={view}
        disabled={!status.ready}
        notices={<PinnedNoticesSlot notices={status.notices} onAnswer={answer} reload={reload} />}
        onSignIn={onSignIn}
        onLogout={() => {
          setConfirming(true);
        }}
      >
        <SyncStatusLines line={line} damaged={status.damaged} />
        {named && <DeviceNameForm field={deviceName} />}
      </SignInSection>
      {asked && (
        <Suspense fallback={null}>
          <SyncQuestionSlot
            key={asked.press}
            notice={asked.notice}
            openClearDevice={openClearDevice}
          />
        </Suspense>
      )}
      <SignOutDialog
        open={confirming}
        onOpenChange={setConfirming}
        onSignOut={() => {
          // The box is still drawn while it fades: one sign-out only.
          if (!confirming) return;
          guardSecondPress();
          setConfirming(false);
          onSignOut();
        }}
        onClearDevice={() => {
          setConfirming(false);
          openClearDevice();
        }}
      />
    </>
  );
}
