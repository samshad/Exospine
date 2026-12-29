import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

import { GOOGLE_SYNC_TEXT, SIGN_IN_TEXT, type SignInView } from '../model/sign-in-view';

export interface SignInSectionProps {
  readonly view: SignInView;
  readonly onSignIn: () => void;
  readonly onLogout: () => void;
}

/** "Google Sync" on Data & Backup: the state, the account, and the way out or back in. */
export function SignInSection({ view, onSignIn, onLogout }: SignInSectionProps) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h2>{GOOGLE_SYNC_TEXT}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-1 text-sm">
          <p role="status">{view.stateText}</p>
          {view.email !== null && (
            <p className="wrap-anywhere text-muted-foreground">{view.email}</p>
          )}
        </div>
        {/* Stays while its buttons change, so the focus of a gone "Logout" lands on the next one. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {view.canSignOut && (
            <Button
              type="button"
              variant="outline"
              onClick={onLogout}
              className="min-h-11 w-full sm:w-auto"
            >
              Logout
            </Button>
          )}
          {view.canSignIn && (
            <Button type="button" onClick={onSignIn} className="min-h-11 w-full sm:w-auto">
              {SIGN_IN_TEXT}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
