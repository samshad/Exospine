import { isTypingField } from './typing-field';

/** What had the focus when something opened, with its place in case it goes away. */
export interface Opener {
  readonly element: HTMLElement;
  readonly trail: readonly Step[];
}

/** One ancestor, inside out: the child that held the opener, and the opener's place in that child. */
interface Step {
  readonly parent: Element;
  readonly at: number;
  readonly nth: number;
}

const FOCUSABLE =
  'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex="0"]';
const HIDDEN = '[aria-hidden="true"], [hidden], [inert]';
const DIALOG = '[role="dialog"]';
const CLOSED_DIALOG = `${DIALOG}[data-state="closed"]`;

function focusables(root: Element): HTMLElement[] {
  const found = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
  if (root instanceof HTMLElement && root.matches(FOCUSABLE)) found.unshift(root);
  return found.filter((element) => element.closest(HIDDEN) === null);
}

/** The opener of each dialog, so one opened from a closed dialog finds the way back. */
const openers = new WeakMap<Element, Opener | null>();
/** An opener inside the dialog, or whose way back leads through it, never takes the first one's place. */
export function keepOpener(dialog: Element, opener: Opener | null): void {
  for (let step = opener; step !== null; step = openerBefore(step)) {
    if (step.element.closest(DIALOG) === dialog) return;
  }
  openers.set(dialog, opener);
}

/** The opener of the dialog that holds this one. */
function openerBefore({ element }: Opener): Opener | null {
  const dialog = element.closest(DIALOG);
  return dialog === null ? null : (openers.get(dialog) ?? null);
}

/** Null when nothing had the focus: then nobody gets it back. A menu's opener is its button. */
export function captureOpener(from: Element | null = document.activeElement): Opener | null {
  if (!(from instanceof HTMLElement) || from === document.body) return null;
  const menu = from.closest('[role="menu"], [role="listbox"]');
  const button = menu === null ? null : document.querySelector(`[aria-controls="${menu.id}"]`);
  if (button !== null && !menu?.contains(button)) return captureOpener(button);

  const trail: Step[] = [];
  let branch: Element = from;
  while (branch.parentElement !== null) {
    const parent: Element = branch.parentElement;
    trail.push({
      parent,
      at: [...parent.children].indexOf(branch),
      nth: Math.max(0, focusables(branch).indexOf(from)),
    });
    branch = parent;
  }
  return { element: from, trail };
}

/** The opener itself or, when it went away with its dialog, the opener of that dialog. */
function wayBack(opener: Opener): HTMLElement | null {
  const { element } = opener;
  if (element.isConnected && element.closest(CLOSED_DIALOG) === null) return element;
  const before = openerBefore(opener);
  return before === null ? null : wayBack(before);
}

/** The same control of the next item, else of the one before, else one level up on the same page. */
function neighbour({ trail }: Opener): HTMLElement | null {
  for (const { parent, at, nth } of trail) {
    if (!parent.isConnected) continue;
    // Another page took its place: nothing there is near.
    if (parent.matches('main, body')) return null;
    const items = [...parent.children];
    for (const item of [...items.slice(at), ...items.slice(0, at).reverse()]) {
      const controls = focusables(item);
      const same = controls[nth] ?? controls.at(-1);
      if (same !== undefined) return same;
    }
  }
  return null;
}

/** A tab opens its panel on focus: one that is not chosen gives way to the chosen one of its list. */
function chosenTab(target: HTMLElement): HTMLElement {
  if (target.getAttribute('aria-selected') !== 'false') return target;
  const list = target.closest('[role="tablist"]');
  return list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? target;
}

/** On touch, a returned focus neither moves the page nor opens the keyboard. */
function focusQuietly(opener: HTMLElement): void {
  const target = chosenTab(opener);
  const touch =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (touch && isTypingField(target)) return;
  target.focus({ preventScroll: touch });
}

interface FocusBackOptions {
  /** Off: a caller that has its own place for when the opener is gone. */
  readonly orNeighbour?: boolean;
  /** Ends the wait for a disabled opener. */
  readonly leaving?: AbortSignal;
}

/**
 * Gives the focus back, at once or, while the target is disabled, when it is enabled again.
 * Undefined when there is nothing to focus; else the call that stops the wait, as do leaving and a
 * focus that moved on. On another page nothing gets the focus.
 */
export function focusBack(
  opener: Opener | null,
  { orNeighbour = true, leaving }: FocusBackOptions = {},
): (() => void) | undefined {
  if (opener === null) return undefined;
  const target = wayBack(opener) ?? (orNeighbour ? neighbour(opener) : null);
  if (target === null) return undefined;

  // React can use the same button again on the next page.
  const page = location.pathname;
  const done = new AbortController();
  const observer = new MutationObserver(() => {
    if (target.hasAttribute('disabled')) return;
    stop();
    if (location.pathname === page) focusQuietly(target);
  });
  const stop = () => {
    observer.disconnect();
    done.abort();
  };
  if (!target.hasAttribute('disabled')) {
    focusQuietly(target);
    return stop;
  }
  const moved = ({ target: focused }: FocusEvent) => {
    // A dialog that holds the opener catches a dropped focus: nobody moved it.
    if (!(focused instanceof Node && focused.contains(target))) stop();
  };
  document.addEventListener('focusin', moved, { signal: done.signal });
  leaving?.addEventListener('abort', stop, { signal: done.signal });
  observer.observe(target, { attributeFilter: ['disabled'] });
  return stop;
}
