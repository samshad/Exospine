import { type AttachmentAccess, attachmentAccess } from '@/domain/attachments/attachment-access';
import { useOnline } from '@/shared/hooks/use-online';
import { SIGN_IN_OFFERED } from '@/shared/lib/sign-in-offered';

import { useSession } from './use-session';
import { useSyncStatus } from './use-sync';

/** `locked`: a Closed Account, a locked Transfer, or a form without Save. */
export function useAttachmentAccess({ locked }: { readonly locked: boolean }): AttachmentAccess {
  const session = useSession();
  const status = useSyncStatus();
  const online = useOnline();
  return attachmentAccess({
    offered: SIGN_IN_OFFERED,
    session: session.kind,
    // Not known until Sync has read its own state.
    tied: status.ready && status.tie !== null,
    online,
    notices: status.notices,
    locked,
  });
}
