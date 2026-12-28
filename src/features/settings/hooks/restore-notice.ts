import { useEffect } from 'react';
import { create } from 'zustand';

/** Owner: the Data & Backup page. Lifetime: from a Restore until the page is left or another file is picked; in memory only, module-level because the Restore unmounts and remounts the page. */
const useRestoreNoticeStore = create<{ text: string | null }>(() => ({ text: null }));

export function setRestoreNotice(text: string | null): void {
  useRestoreNoticeStore.setState({ text });
}

let openPages = 0;

/** The notice for the page that shows it, dropped once that page is left. */
export function useRestoreNotice(): string | null {
  const text = useRestoreNoticeStore((state) => state.text);
  useEffect(() => {
    openPages += 1;
    return () => {
      openPages -= 1;
      // StrictMode cleans up and mounts again in one turn: check after it, not now.
      queueMicrotask(() => {
        if (openPages === 0) setRestoreNotice(null);
      });
    };
  }, []);
  return text;
}
