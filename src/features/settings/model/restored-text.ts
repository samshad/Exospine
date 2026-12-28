import { countedLabel } from '@/domain';

const BROKEN_LINK = { singular: 'broken link', plural: 'broken links' };

export function restoredText(repairedCount: number): string {
  // A healthy file keeps the spec's exact wording, with no full stop.
  if (repairedCount === 0) return 'Backup restored';
  const verb = repairedCount === 1 ? 'was' : 'were';
  return `Backup restored. ${countedLabel(repairedCount, BROKEN_LINK)} in the file ${verb} repaired.`;
}
