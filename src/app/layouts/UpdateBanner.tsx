import { Button } from '@/components/ui/button';
import { Loader2Icon } from 'lucide-react';

interface UpdateBannerProps {
  /** Reload was pressed and is waiting for saves. */
  busy: boolean;
  onReload: () => void;
}

/** Says a new version is ready; the person chooses when to reload. */
export function UpdateBanner({ busy, onReload }: UpdateBannerProps) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-muted px-4 py-2 text-sm"
    >
      <span>A new version is ready</span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        aria-busy={busy}
        onClick={onReload}
      >
        {busy && <Loader2Icon className="animate-spin" aria-hidden="true" />}
        Reload
      </Button>
    </div>
  );
}
