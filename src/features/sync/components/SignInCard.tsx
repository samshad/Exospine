import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

import { type SignInBadge, SIGN_IN_TEXT } from '../model/sign-in-view';

// The parts that sign-in puts into the Data & Backup card of Settings. The card is not here.

export function CardSignInBadge({ text, variant }: SignInBadge) {
  return <Badge variant={variant}>{text}</Badge>;
}

export function CardSignInEmail({ email }: { readonly email: string }) {
  return (
    <p className="col-span-full min-w-0 text-sm wrap-anywhere text-muted-foreground">
      Signed in as {email}
    </p>
  );
}

export function CardSignInButton({ onSignIn }: { readonly onSignIn: () => void }) {
  return (
    <Button type="button" onClick={onSignIn} className="min-h-11 w-full sm:w-auto">
      {SIGN_IN_TEXT}
    </Button>
  );
}
