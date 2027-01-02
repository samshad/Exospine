import { useLateLink } from '@/db';
import { useEffect } from 'react';
import { toast } from 'sonner';

/** Settles uploads of saved Entries in the background and toasts any that could not be added. */
export function AttachmentLinker() {
  const lateLink = useLateLink();

  useEffect(() => {
    for (const msg of lateLink.messages) {
      toast(msg.text);
      lateLink.dismiss(msg.id);
    }
  }, [lateLink]);

  return null;
}
