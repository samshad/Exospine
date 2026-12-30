import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { type ReactNode } from 'react';

import { GOOGLE_SYNC_TEXT, SIGN_IN_TEXT, type SignInView } from '../model/sign-in-view';

export interface SignInSectionProps {
  readonly view: SignInView;
  /** Off while the Sync status is not read. */
  readonly disabled: boolean;
  /** Stands above the sign-in state. */
  readonly notices: ReactNode;
  /** Stands between the account and the buttons. */
  readonly children: ReactNode;
  readonly onSignIn: () => void;
  readonly onLogout: () => void;
}

/** "Google Sync" on Data & Backup: notices, account, status, and the way out or back in. */
export function SignInSection({
  view,
  disabled,
  notices,
  children,
  onSignIn,
  onLogout,
}: SignInSectionProps) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h2>{GOOGLE_SYNC_TEXT}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {notices}
        <div className="flex min-w-0 flex-col gap-1 text-sm">
          <p role="status">{view.stateText}</p>
          {view.email !== null && (
            <p className="wrap-anywhere text-muted-foreground">{view.email}</p>
          )}
        </div>
        {children}
        {/* Stays while its buttons change, so the focus of a gone "Logout" lands on the next one. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {view.canSignOut && (
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={onLogout}
              className="min-h-11 w-full sm:w-auto"
            >
              Logout
            </Button>
          )}
          {view.canSignIn && (
            <Button
              type="button"
              disabled={disabled}
              onClick={onSignIn}
              className="min-h-11 w-full sm:w-auto"
            >
              {SIGN_IN_TEXT}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
