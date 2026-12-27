/** Said when a run was refused; the reason follows it, and its rows still wait. */
export const AUTO_PAY_FAILED_TEXT = 'Auto-pay did not run.';

/** The toast after an auto-pay run that paid something (no Undo). */
export function autoPaidText(paid: number): string {
  return paid === 1
    ? 'Paid 1 scheduled entry automatically.'
    : `Paid ${String(paid)} scheduled entries automatically.`;
}
