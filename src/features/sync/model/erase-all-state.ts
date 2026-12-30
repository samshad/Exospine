export interface EraseAllState {
  /** Whether the Danger zone has the row at all. */
  readonly shown: boolean;
  readonly open: boolean;
  readonly isErasing: boolean;
  /** Asked at each press of Back, as `isErasing` comes a moment after the press. */
  readonly isEraseRunning: () => boolean;
  /** Set once the Erase has begun and is not done: it goes on by itself. */
  readonly unfinished: string | null;
  /** Why the button is off, apart from the typed word. */
  readonly blocked: string | null;
  /** What the last press answered. */
  readonly fault: string | null;
  readonly typed: string;
  readonly isExportingBackup: boolean;
  readonly onDownloadBackup: () => void;
  readonly onType: (typed: string) => void;
  readonly onOpen: () => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => void;
}
