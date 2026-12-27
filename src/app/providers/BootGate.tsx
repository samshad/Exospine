import { DatabaseProvider, type StartupResult } from '@/db';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { ParkedTabPage } from '../pages/ParkedTabPage';
import { StorageFailurePage } from '../pages/StorageFailurePage';

interface BootGateProps {
  start: () => Promise<StartupResult>;
  children: ReactNode;
}

/** Opens the database once, then shows the app, the Parked Tab page or the Storage Failure page. */
export function BootGate({ start, children }: BootGateProps) {
  const [result, setResult] = useState<StartupResult | null>(null);
  // A ref, so React's development double-run of effects still opens storage once.
  const started = useRef<Promise<StartupResult> | null>(null);

  useEffect(() => {
    started.current ??= start();
    let cancelled = false;
    void started.current.then((outcome) => {
      if (!cancelled) setResult(outcome);
    });
    return () => {
      cancelled = true;
    };
  }, [start]);

  if (!result) return null;
  if (result.kind === 'storage-failure') return <StorageFailurePage reason={result.reason} />;
  if (result.kind === 'parked') return <ParkedTabPage onUseHere={result.useHere} />;
  return <DatabaseProvider database={result.database}>{children}</DatabaseProvider>;
}
