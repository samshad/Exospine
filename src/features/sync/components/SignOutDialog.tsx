import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface SignOutDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSignOut: () => void;
  readonly onClearDevice: () => void;
}

/** "Sign out of Google?": leave the data here, or clear this device as well. */
export function SignOutDialog({
  open,
  onOpenChange,
  onSignOut,
  onClearDevice,
}: SignOutDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sign out of Google?</DialogTitle>
          <DialogDescription>
            Your data stays on this device. Your other devices may need to sign in again.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col sm:flex-row">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onOpenChange(false);
            }}
            className="min-h-11 w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onClearDevice}
            className="min-h-11 w-full text-destructive sm:w-auto"
          >
            Clear This Device
          </Button>
          <Button type="button" onClick={onSignOut} className="min-h-11 w-full sm:w-auto">
            Sign out
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
