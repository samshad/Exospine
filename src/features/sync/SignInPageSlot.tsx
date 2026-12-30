import { useSyncStatus } from '@/db';
import { deviceTimeZone } from '@/shared/lib/device-clock';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';

import { DeviceNameForm } from './components/DeviceNameForm';
import { PinnedNotices } from './components/PinnedNotices';
import { SignInSection } from './components/SignInSection';
import { SignOutDialog } from './components/SignOutDialog';
import { SyncStatusLines } from './components/SyncStatusLines';
import { useDeviceNameField } from './hooks/use-device-name-field';
import type { NoticeHandlers } from './hooks/use-notice-buttons';
import { useCheckSignIn, useSignIn } from './hooks/use-sign-in';
import { syncStatusLine } from './model/sync-status-line';

export interface SignInPageSlotProps {
  /** Opens the page's own Clear This Device box. */
  readonly openClearDevice: () => void;
  /** The app's Reload, for a notice that asks for one. */
  readonly reload: NoticeHandlers['reload'];
}

/** The Google Sync section of Data & Backup, with its sign-out box. */
export function SignInPageSlot({ openClearDevice, reload }: SignInPageSlotProps) {
  const status = useSyncStatus();
  const { view, onSignIn, onSignOut } = useSignIn(status.tie !== null);
  useCheckSignIn();
  const deviceName = useDeviceNameField();
  const [confirming, setConfirming] = useState(false);
  if (view === null) return null;

  const signedOut = view.canSignIn || status.notices.some(({ kind }) => kind === 'wrong-account');
  // Not on a Device that never used Sync.
  const named = status.ready && (status.tie !== null || !view.canSignIn);
  // The answer boxes of #880 open from here.
  const answer = () => undefined;

  return (
    <>
      <SignInSection
        view={view}
        disabled={!status.ready}
        notices={<PinnedNotices notices={status.notices} onAnswer={answer} reload={reload} />}
        onSignIn={onSignIn}
        onLogout={() => {
          setConfirming(true);
        }}
      >
        <SyncStatusLines
          line={syncStatusLine(status, signedOut, deviceTimeZone())}
          damaged={status.damaged}
        />
        {named && <DeviceNameForm field={deviceName} />}
      </SignInSection>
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
