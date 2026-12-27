import { KIND_WORD, type KindSwitchImpact } from '@/domain';

export interface KindSwitchText {
  readonly title: string;
  readonly lines: readonly string[];
  readonly footer: string;
  readonly confirm: string;
}

const FOOTER = "Past Income and Expense totals will update. Account balances won't change.";
const TAX_FOOTER =
  "Past Income, Expense and tax totals will update. Account balances won't change.";

/** The Kind switch dialog's words: a line appears only where its count is above 0. */
export function kindSwitchText(
  name: string,
  impact: KindSwitchImpact,
  taxOn: boolean,
): KindSwitchText {
  const to = KIND_WORD[impact.to];
  const lines: string[] = [];
  const { becomeRefunds, refundsBecomeOrdinary, subcategories, budgets } = impact;
  if (becomeRefunds > 0) {
    lines.push(
      becomeRefunds === 1
        ? '1 entry will become a Refund'
        : `${String(becomeRefunds)} entries will become Refunds`,
    );
  }
  if (refundsBecomeOrdinary > 0) {
    lines.push(
      refundsBecomeOrdinary === 1
        ? `1 Refund will count as ${to}`
        : `${String(refundsBecomeOrdinary)} Refunds will count as ${to}`,
    );
  }
  if (subcategories > 0) {
    lines.push(
      subcategories === 1
        ? `1 subcategory will also switch to ${to}`
        : `${String(subcategories)} subcategories will also switch to ${to}`,
    );
  }
  if (budgets > 0) {
    lines.push(
      budgets === 1
        ? '1 budget references this category'
        : `${String(budgets)} budgets reference this category`,
    );
  }
  const footer = taxOn ? TAX_FOOTER : FOOTER;
  return { title: `Switch "${name}" to ${to}?`, lines, footer, confirm: `Switch to ${to}` };
}
