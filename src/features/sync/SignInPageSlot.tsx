import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';

import { SignInSection } from './components/SignInSection';
import { SignOutDialog } from './components/SignOutDialog';
import { useCheckSignIn, useSignIn } from './hooks/use-sign-in';

export interface SignInPageSlotProps {
  /** Opens the page's own Clear This Device box. */
  readonly openClearDevice: () => void;
}

/** The sign-in section of Data & Backup, with its sign-out box. */
export function SignInPageSlot({ openClearDevice }: SignInPageSlotProps) {
  const { view, onSignIn, onSignOut } = useSignIn();
  useCheckSignIn();
  const [confirming, setConfirming] = useState(false);
  if (view === null) return null;

  return (
    <>
      <SignInSection
        view={view}
        onSignIn={onSignIn}
        onLogout={() => {
          setConfirming(true);
        }}
      />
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
