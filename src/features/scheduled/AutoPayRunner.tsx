import { useAutoPay } from './hooks/use-auto-pay';

/** Renders nothing: mount it once, inside the ready database, so only the tab that owns it runs auto-pay. */
export function AutoPayRunner() {
  useAutoPay();
  return null;
}
