import type { RetentionDays } from '@/domain';

export interface RetentionPickerState {
  days: RetentionDays;
  /** A shorter value waiting for "Apply & delete", with how many items it would delete. */
  pending: { days: RetentionDays; removed: number } | null;
  busy: boolean;
  onChange: (raw: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}
