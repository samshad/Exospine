import { ICON_NAMES } from '@/domain';

export interface CategoryIconChoice {
  /** The lucide icon name, stored in `categories.icon`. */
  readonly name: string;
  /** Fills "Category name" while it is empty or untouched. */
  readonly suggestion: string;
}

/** The icons a Category can wear, each with the plain name it suggests. */
export const CATEGORY_ICONS: readonly CategoryIconChoice[] = [
  { name: ICON_NAMES.shoppingCart, suggestion: 'Groceries' },
  { name: ICON_NAMES.utensils, suggestion: 'Dining Out' },
  { name: 'Coffee', suggestion: 'Coffee' },
  { name: 'Car', suggestion: 'Transport' },
  { name: 'Fuel', suggestion: 'Fuel' },
  { name: ICON_NAMES.house, suggestion: 'Housing' },
  { name: ICON_NAMES.zap, suggestion: 'Utilities' },
  { name: 'Smartphone', suggestion: 'Mobile & Internet' },
  { name: ICON_NAMES.heartPulse, suggestion: 'Health' },
  { name: ICON_NAMES.shoppingBag, suggestion: 'Shopping' },
  { name: 'Shirt', suggestion: 'Clothing' },
  { name: ICON_NAMES.film, suggestion: 'Entertainment' },
  { name: 'Plane', suggestion: 'Travel' },
  { name: 'GraduationCap', suggestion: 'Education' },
  { name: 'Gift', suggestion: 'Gifts' },
  { name: 'PawPrint', suggestion: 'Pets' },
  { name: 'Baby', suggestion: 'Kids' },
  { name: 'Wrench', suggestion: 'Repairs' },
  { name: 'Receipt', suggestion: 'Bills' },
  { name: 'Landmark', suggestion: 'Taxes' },
  { name: 'PiggyBank', suggestion: 'Savings' },
  { name: ICON_NAMES.wallet, suggestion: 'Salary' },
  { name: 'Briefcase', suggestion: 'Office' },
  { name: 'Hammer', suggestion: 'House and Garden' },
  { name: 'Scissors', suggestion: 'Haircut' },
  { name: ICON_NAMES.bus, suggestion: 'Public Transport' },
  { name: 'Dumbbell', suggestion: 'Hobbies and Sports' },
  { name: 'Umbrella', suggestion: 'Insurance' },
  { name: 'Armchair', suggestion: 'Pension and Retirement' },
  { name: 'HandCoins', suggestion: 'Government Benefits' },
  { name: ICON_NAMES.store, suggestion: 'Shop' },
  { name: 'KeyRound', suggestion: 'Rental Income' },
  { name: 'Users', suggestion: 'Family' },
  { name: ICON_NAMES.circlePlus, suggestion: 'Extra Income' },
  { name: ICON_NAMES.tag, suggestion: 'Other' },
];

/** The name an icon suggests, or null for an unknown icon. */
export function suggestionFor(name: string): string | null {
  return CATEGORY_ICONS.find((icon) => icon.name === name)?.suggestion ?? null;
}
