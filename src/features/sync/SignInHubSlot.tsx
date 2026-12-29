import { type ReactNode } from 'react';

import { CardSignInBadge, CardSignInButton, CardSignInEmail } from './components/SignInCard';
import { useSignIn } from './hooks/use-sign-in';
import { MANAGE_SYNC_TEXT } from './model/sign-in-view';

/** What sign-in changes on the card; the app page matches it to the card of `settings`. */
interface CardParts {
  badge?: ReactNode;
  note?: ReactNode;
  linkText?: string;
  button?: ReactNode;
}

export interface SignInHubSlotProps {
  readonly render: (parts: CardParts) => ReactNode;
}

/** Draws the Data & Backup card of Settings with the sign-in parts. */
export function SignInHubSlot({ render }: SignInHubSlotProps) {
  const { view, onSignIn } = useSignIn();
  if (view === null) return render({});

  const parts: CardParts =
    view.status === 'local-only'
      ? { button: <CardSignInButton onSignIn={onSignIn} /> }
      : { linkText: MANAGE_SYNC_TEXT };
  if (view.badge !== null) parts.badge = <CardSignInBadge {...view.badge} />;
  if (view.email !== null) parts.note = <CardSignInEmail email={view.email} />;
  return render(parts);
}
