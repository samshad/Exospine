import { RETENTION_CHOICES, type RetentionDays } from '@/domain';

export const retentionLabel = 'Keep for';

export const retentionOptions = RETENTION_CHOICES.map((days) => ({
  days,
  value: String(days),
  text: `${String(days)} days`,
}));

/** The spec's confirm title for a shorter "Keep for". */
export const retentionConfirmTitle = (days: RetentionDays) =>
  `Keep items for ${String(days)} days?`;

/** Non-spec wording: what the confirm will delete. */
export const retentionConfirmBody = (removed: number) =>
  `${String(removed)} ${removed === 1 ? 'item' : 'items'} older than that will be deleted from every device. This cannot be undone.`;

export const retentionConfirmLabel = 'Apply & delete';

/** Non-spec wording: the save failed. */
export const retentionFailedText = (reason: string) => `Could not change Keep for: ${reason}`;
