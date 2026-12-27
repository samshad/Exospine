/** The Installments a run of payments will try, for the filed-return question (ADR 0046). */
import type { Entry } from '../entries/entry';
import { loanPassSteps } from '../schedule/batch-pay';

/**
 * Every waiting Installment the loan passes would reach, each as the run would post it (on its
 * step's date). One the loan rule will refuse is only known when tried, so it is here too.
 */
export function installmentsDueFiled(
  waiting: readonly Entry[],
  ctx: Parameters<typeof loanPassSteps>[1],
): Entry[] {
  const rows = new Map(waiting.map((row) => [row.id, row]));
  const skip = new Set(ctx.skip);
  const due: Entry[] = [];
  let steps = loanPassSteps(waiting, ctx);
  while (steps.length > 0) {
    for (const step of steps) {
      skip.add(step.rowId);
      const row = rows.get(step.rowId);
      if (row !== undefined) due.push({ ...row, status: 'posted', occurredOn: step.paidOn });
    }
    steps = loanPassSteps(waiting, { ...ctx, skip });
  }
  return due;
}
