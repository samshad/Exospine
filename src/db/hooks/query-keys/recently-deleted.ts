export const recentlyDeletedKeys = {
  recentlyDeleted: ['recently-deleted'] as const,
  recentlyDeletedList: (days: number) => ['recently-deleted', 'list', days] as const,
};
