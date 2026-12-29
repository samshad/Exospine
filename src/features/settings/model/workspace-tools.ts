import { SAVED_TITLES_TEXT } from '@/domain';
import { BOOKS_TEXT, HOME_AND_BUSINESS_BOOKS_TEXT } from '@/shared/lib/common-texts';
import {
  MANAGE_CATEGORIES_HINT,
  MANAGE_CATEGORIES_TEXT,
  RECENTLY_DELETED_TEXT,
} from '@/shared/lib/settings-texts';

/** The links of the Settings hub's Workspace Tools card. */
export const WORKSPACE_TOOLS = [
  {
    to: '/settings/categories',
    label: MANAGE_CATEGORIES_TEXT,
    description: MANAGE_CATEGORIES_HINT,
  },
  {
    to: '/settings/books',
    label: BOOKS_TEXT,
    description: HOME_AND_BUSINESS_BOOKS_TEXT,
  },
  {
    to: '/settings/saved-titles',
    label: SAVED_TITLES_TEXT,
    description: 'Auto-title rules & defaults',
  },
  {
    to: '/settings/recently-deleted',
    label: RECENTLY_DELETED_TEXT,
    description: 'Restore anything you deleted',
  },
] as const;
