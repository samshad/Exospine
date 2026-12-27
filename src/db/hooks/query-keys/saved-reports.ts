import type { SavedReportId } from '@/domain';

export const savedReportKeys = {
  savedReports: ['saved-reports'] as const,
  savedReport: (id: SavedReportId) => ['saved-reports', id] as const,
};
