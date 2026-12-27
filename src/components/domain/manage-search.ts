import { foldText } from '@/domain';

/** True when `name` holds the typed `search`, ignoring case and accents (an empty search matches all). */
export const matchesSearch = (name: string, search: string) =>
  foldText(name).includes(foldText(search.trim()));
