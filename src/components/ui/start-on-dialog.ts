/**
 * An `onOpenAutoFocus` for a dialog or sheet whose first control has a tooltip: starts on the box
 * itself. Focus on that control would open its tooltip, and the first Escape would only close that.
 */
export function startOnDialog(event: Event): void {
  event.preventDefault();
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
}
