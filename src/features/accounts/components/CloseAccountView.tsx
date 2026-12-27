import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import type { CloseAccountData } from '../model/close-account-data';
import { ClosePlanItem } from './ClosePlanItem';

/** "Close [name]?": the confirm, with a warning line when money is left. */
export function CloseAccountView({ data }: { data: CloseAccountData }) {
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) data.cancel();
      }}
    >
      <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{data.title}</DialogTitle>
          <DialogDescription>{data.text}</DialogDescription>
        </DialogHeader>
        {data.items.map((item) => (
          <ClosePlanItem key={item.key} item={item} disabled={data.saving} />
        ))}
        {data.warning !== null && <p className="text-sm">{data.warning}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={data.saving} onClick={data.cancel}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={data.saving} onClick={data.confirm}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
