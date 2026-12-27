import { Button } from '@/components/ui/button';

import { FailureLayout } from './FailureLayout';

interface StorageFailurePageProps {
  reason: string;
  /** Defaults to reloading the browser page. */
  onReload?: () => void;
}

export function StorageFailurePage({
  reason,
  onReload = () => {
    window.location.reload();
  },
}: StorageFailurePageProps) {
  return (
    <FailureLayout
      frame="app"
      title="Exospine can't open its storage"
      details={reason}
      lines={
        <>
          <p className="text-sm text-muted-foreground">
            Your data is kept in this browser, so Exospine cannot run without it. Try one of these:
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Use a normal window (private or incognito windows cannot keep data).</li>
            <li>Free some space on this device.</li>
            <li>Try another browser.</li>
          </ul>
        </>
      }
      actions={
        <Button type="button" onClick={onReload}>
          Reload
        </Button>
      }
    />
  );
}
