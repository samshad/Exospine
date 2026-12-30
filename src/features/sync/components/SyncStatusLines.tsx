import { damagedText } from '../model/sync-status-line';

interface SyncStatusLinesProps {
  /** Empty while the status is read; null for no line. */
  readonly line: string | null;
  /** The names of the Devices whose file is damaged. */
  readonly damaged: readonly string[];
}

/** Where the data stands, and whose data could not be read. */
export function SyncStatusLines({ line, damaged }: SyncStatusLinesProps) {
  if (line === null && damaged.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm wrap-anywhere">
      {line !== null && (
        <p aria-live="polite" aria-busy={line === ''}>
          {line}
        </p>
      )}
      {[...new Set(damaged)].map((device) => (
        <p key={device} className="text-destructive">
          {damagedText(device)}
        </p>
      ))}
    </div>
  );
}
