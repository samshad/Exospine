import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { startOnDialog } from '@/components/ui/start-on-dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { Account, Budget, Category, CurrencyCode, EntryFilter, Goal, Loan } from '@/domain';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { SIDE_PANEL_QUERY } from '@/shared/lib/layout-queries';
import { XIcon } from 'lucide-react';
import { useState } from 'react';

import { useFormatting } from '../formatting-context';
import { TAXED_ONLY_TEXT } from './filter-chips';
import { isAmountText } from './panel-draft';
import { AccountsSection } from './AccountsSection';
import { BudgetsSection } from './BudgetsSection';
import { CategoriesSection } from './CategoriesSection';
import { AmountSection, KindSections, StatusSection } from './PanelSections';
import { SwitchRow } from './SwitchRow';

interface FiltersPanelProps {
  open: boolean;
  /** The filter now in force; the panel edits a copy until Apply. */
  filter: EntryFilter;
  /** Every Category and Subcategory. */
  categories: readonly Category[];
  accounts: readonly Account[];
  budgets: readonly Budget[];
  /** The Goals and Loans to pick from (archived ones show while picked); empty until they load. */
  goals: readonly Goal[];
  loans: readonly Loan[];
  /** The currencies to choose from. */
  currencies: readonly CurrencyCode[];
  onOpenChange: (open: boolean) => void;
  onApply: (filter: EntryFilter) => void;
  /** Hides the Accounts section, for a screen that already shows one Account. Default false. */
  hideAccounts?: boolean;
  /** Hides Direction and Entry type, for a screen whose figures need both. Default false. */
  hideKinds?: boolean;
  /** Offers the "Taxed only" switch, for a screen that has it while Tax is on. Default false. */
  showTaxedOnly?: boolean;
  /** Offers Paid status, for a screen that lists waiting and skipped Entries. Default false. */
  showStatus?: boolean;
  /** Where focus goes when the panel closes; the caller returns it to the opener. */
  onCloseAutoFocus?: (event: Event) => void;
}

function PanelBody({
  filter,
  categories,
  accounts,
  budgets,
  goals,
  loans,
  currencies,
  onOpenChange,
  onApply,
  hideAccounts = false,
  hideKinds = false,
  showTaxedOnly = false,
  showStatus = false,
}: Omit<FiltersPanelProps, 'open' | 'onCloseAutoFocus'>) {
  const [draft, setDraft] = useState(filter);
  const { marks } = useFormatting();
  const amountOk = isAmountText(draft.minAmount, marks) && isAmountText(draft.maxAmount, marks);
  return (
    <>
      <SheetHeader>
        <SheetTitle>Filters</SheetTitle>
        <SheetDescription>Narrow the entries by what they hold.</SheetDescription>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <SheetClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Close entry filters"
                  className="absolute top-3 right-3"
                >
                  <XIcon />
                </Button>
              </SheetClose>
            </TooltipTrigger>
            <TooltipContent>Close entry filters</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </SheetHeader>
      <div className="grid flex-1 content-start gap-4 overflow-y-auto px-4">
        <CategoriesSection draft={draft} onDraft={setDraft} categories={categories} />
        <AmountSection draft={draft} onDraft={setDraft} marks={marks} />
        {!hideAccounts && <AccountsSection draft={draft} onDraft={setDraft} accounts={accounts} />}
        <BudgetsSection
          draft={draft}
          onDraft={setDraft}
          budgets={budgets}
          goals={goals}
          loans={loans}
        />
        {showStatus && <StatusSection draft={draft} onDraft={setDraft} />}
        <KindSections
          draft={draft}
          onDraft={setDraft}
          currencies={currencies}
          hideKinds={hideKinds}
        />
        {showTaxedOnly && (
          <SwitchRow
            label={TAXED_ONLY_TEXT}
            checked={draft.taxedOnly}
            onChange={(taxedOnly) => {
              setDraft({ ...draft, taxedOnly });
            }}
          />
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t p-4">
        <Button
          type="button"
          variant="ghost"
          className="mr-auto"
          onClick={() => {
            setDraft({
              ...draft,
              categoryIds: [],
              notTheseCategories: false,
              subcategoryIds: [],
              noSubcategory: false,
              minAmount: '',
              maxAmount: '',
              accountIds: [],
              budgetIds: [],
              noBudget: false,
              goalIds: [],
              noGoal: false,
              loanIds: [],
              noLoan: false,
              directions: [],
              types: [],
              statuses: [],
              currencies: [],
              taxedOnly: false,
            });
          }}
        >
          Reset
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            onOpenChange(false);
          }}
        >
          Cancel
        </Button>
        <Button
          type="button"
          disabled={!amountOk}
          onClick={() => {
            onApply(draft);
            onOpenChange(false);
          }}
        >
          Apply
        </Button>
      </div>
    </>
  );
}

/**
 * The "More filters" panel. It edits a draft: Apply commits it, Cancel and the
 * close button drop it, Reset clears the draft's panel choices (not Search,
 * Dates, Side or Sort, which live on the toolbar).
 */
export function FiltersPanel({ open, onOpenChange, onCloseAutoFocus, ...rest }: FiltersPanelProps) {
  const wide = useMediaQuery(SIDE_PANEL_QUERY);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={wide ? 'right' : 'bottom'}
        showCloseButton={false}
        onCloseAutoFocus={onCloseAutoFocus}
        onOpenAutoFocus={startOnDialog}
        className={wide ? undefined : 'max-h-[85dvh]'}
      >
        {open ? <PanelBody {...rest} onOpenChange={onOpenChange} /> : null}
      </SheetContent>
    </Sheet>
  );
}
