import type {
  Account,
  Book,
  Category,
  CategoryHelp,
  CategoryId,
  CategoryKind,
  CivilDate,
  CurrencyCode,
  CurrencyInfo,
  SchedulePreset,
  TouchedField,
} from '@/domain';
import type { WaitingSessionControls } from '@/shared/hooks/use-waiting-session';
import type { LoadStatus } from '@/shared/lib/load-status';

import type { BudgetForm, BudgetFormErrors } from './budget-form';

/** What the Budget editor View draws and calls; the hook fills it in. */
export interface BudgetEditorData extends WaitingSessionControls {
  readonly title: string;
  readonly loadFailed: boolean;
  readonly status: LoadStatus;
  readonly form: BudgetForm;
  readonly errors: BudgetFormErrors;
  /** `null` until the currency is known. */
  readonly currency: CurrencyInfo | null;
  readonly books: readonly Book[];
  readonly accounts: readonly Account[];
  readonly categories: readonly Category[];
  /** What the Category checklist needs; it draws nothing until `ready`. */
  readonly scopeList: {
    readonly ready: boolean;
    readonly help: CategoryHelp;
    /** The Categories with a Category Limit. */
    readonly limited: readonly CategoryId[];
    /** The Subcategories with spending in the current period. */
    readonly spent: ReadonlySet<CategoryId>;
    readonly openedPicks: readonly CategoryId[];
  };
  /** The currencies on offer as pills. */
  readonly currencies: readonly CurrencyCode[];
  /** A saved Budget: its Tracking mode is locked. */
  readonly editing: boolean;
  /** The saved Budget's currency was changed in the form. */
  readonly currencyChanged: boolean;
  /** Set while a Side switch waits on the person's answer. */
  readonly sideSwitch: {
    readonly to: CategoryKind;
    readonly limits: number;
    readonly confirm: () => void;
    readonly keepEditing: () => void;
  } | null;
  /** The saved Budget's Category limits page and how many limits it holds; null on a new Budget. */
  readonly limitsLink: { readonly to: string; readonly count: number } | null;
  /** Archive or Restore a saved Budget from the editor. */
  readonly archive: {
    readonly visible: boolean;
    readonly archived: boolean;
    readonly run: () => void;
  };
  readonly today: CivilDate;
  /** True while the form has a problem: Save stays disabled. */
  readonly invalid: boolean;
  /** An existing Budget can be deleted from the editor. */
  readonly remove: { readonly visible: boolean; readonly run: () => void };
  readonly change: (patch: Partial<BudgetForm>) => void;
  readonly touch: (field: TouchedField) => void;
  readonly pickPreset: (preset: SchedulePreset) => void;
  readonly save: () => void;
}
