import { EXPORTING_CSV_TEXT } from '@/shared/lib/common-texts';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { DownloadIcon } from 'lucide-react';
import type { ComponentProps } from 'react';

import { SteadyButton } from './SteadyButton';

interface CsvButtonProps {
  label: string;
  /** The file is being made: the button says so, keeps the focus, and a press does nothing. */
  busy: boolean;
  /** Nothing to download yet: really `disabled`. */
  shut?: boolean;
  onDownload: () => void;
  icon?: boolean;
  variant?: ComponentProps<typeof SteadyButton>['variant'];
  className?: string;
}

/** The button that makes and downloads a CSV file. */
export function CsvButton({
  label,
  busy,
  shut = false,
  onDownload,
  icon = true,
  variant = 'outline',
  className,
}: CsvButtonProps) {
  return (
    <SteadyButton
      variant={variant}
      className={className}
      off={busy}
      disabled={shut && !busy}
      onClick={() => {
        // It keeps the focus, so a held Enter would make one file after the other.
        spendHeldKeys();
        onDownload();
      }}
    >
      {icon && <DownloadIcon aria-hidden="true" />}
      {busy ? EXPORTING_CSV_TEXT : label}
    </SteadyButton>
  );
}
