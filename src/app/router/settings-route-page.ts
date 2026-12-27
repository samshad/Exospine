import { lazyNamed } from '@/shared/lib/lazy-page';

/** The Settings page, loaded on first visit; the route table and the dialog background share it. */
export const SettingsHubRoutePage = lazyNamed(
  () => import('../pages/SettingsHubPage'),
  'SettingsHubPage',
);
