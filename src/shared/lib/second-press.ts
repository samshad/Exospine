import { isTypingField } from './typing-field';

/**
 * After a save closed a dialog, a second press near the saving press does nothing for a
 * short while, and a new Enter or Space presses nothing. A key still held from before a dialog
 * closed presses nothing until it is let go. Every other press works, except when a dialog closed
 * by itself: then no press works anywhere for that short while.
 */
export const SECOND_PRESS_MS = 500;
export const SECOND_PRESS_PX = 24;

interface Place {
  readonly x: number;
  readonly y: number;
}

/** Place of the last click that went through; null when it had none. */
let last: Place | null = null;
let guarded: (Place & { readonly until: number }) | null = null;
/** The press in progress began on the guarded place, so all of it is stopped. */
let stopping = false;

const held = new Set<string>();
/** Held keys whose press is over: they do nothing until they are let go. */
const spent = new Set<string>();
let keysGuardedUntil = 0;
let everyPressUntil = 0;

/** Call when a finished write closed a dialog. */
export function guardSecondPress(): void {
  const until = performance.now() + SECOND_PRESS_MS;
  keysGuardedUntil = until;
  if (last !== null) guarded = { ...last, until };
}

/** Call when a dialog closed by itself: stops presses in every place, also one in progress. */
export function guardEveryPress(): void {
  everyPressUntil = performance.now() + SECOND_PRESS_MS;
  keysGuardedUntil = everyPressUntil;
  // The next pointer down starts a new press, so this ends with the one in progress.
  stopping = true;
}

/**
 * Call when a dialog closed, however it closed, when the focus moves on to a control that a held key
 * would press, or when a button that keeps the focus must work once for each press (a CSV download).
 */
export function spendHeldKeys(): void {
  for (const key of held) spent.add(key);
}

/** `timeStamp` says when the finger pressed, also when the main thread was busy. */
function isNear(event: MouseEvent): boolean {
  if (event.timeStamp < everyPressUntil) return true;
  return (
    guarded !== null &&
    event.timeStamp < guarded.until &&
    Math.hypot(event.clientX - guarded.x, event.clientY - guarded.y) <= SECOND_PRESS_PX
  );
}

function stop(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

/** Whether the key writes into its field (a space, a new line) and presses nothing. */
function isTyping({ key, target }: KeyboardEvent): boolean {
  return isTypingField(target) && (key === ' ' || !(target instanceof HTMLInputElement));
}

function onKeyDown(event: KeyboardEvent): void {
  last = null;
  stopping = false;
  const { key } = event;
  // Only these two press a button or submit a form.
  if ((key !== 'Enter' && key !== ' ') || event.isComposing) return;
  // A new press: the key was let go, also when its key-up never came (a Mac with Cmd down).
  if (!event.repeat) spent.delete(key);
  held.add(key);
  if (event.timeStamp < keysGuardedUntil && !isTyping(event)) spent.add(key);
  if (spent.has(key)) stop(event);
}

function onKeyUp(event: KeyboardEvent): void {
  held.delete(event.key);
  // The space bar presses a button when it is let go.
  if (spent.delete(event.key)) stop(event);
}

/** Another window gets the key-up, so no key counts as held. */
function onBlur(event: FocusEvent): void {
  if (event.target !== event.currentTarget) return;
  held.clear();
  spent.clear();
}

function onPointerDown(event: MouseEvent): void {
  stopping = isNear(event);
  if (stopping) stop(event);
}

function onPressPart(event: MouseEvent): void {
  if (stopping || isNear(event)) stop(event);
}

function onClick(event: MouseEvent): void {
  // A click from the keyboard, assistive technology or a script has no place.
  if (event.detail === 0 || (event.clientX === 0 && event.clientY === 0)) {
    last = null;
    return;
  }
  if (stopping || isNear(event)) {
    stop(event);
    return;
  }
  last = { x: event.clientX, y: event.clientY };
}

/** Listens in the capture phase; the returned function stops listening and forgets. */
export function watchPresses(target: Window): () => void {
  const controller = new AbortController();
  const options = { capture: true, passive: false, signal: controller.signal };

  target.addEventListener('keydown', onKeyDown, options);
  target.addEventListener('keyup', onKeyUp, options);
  target.addEventListener('blur', onBlur, options);
  target.addEventListener('pointerdown', onPointerDown, options);
  for (const type of ['pointerup', 'mousedown', 'mouseup', 'dblclick'] as const) {
    target.addEventListener(type, onPressPart, options);
  }
  target.addEventListener('click', onClick, options);

  return () => {
    controller.abort();
    last = null;
    guarded = null;
    stopping = false;
    held.clear();
    spent.clear();
    keysGuardedUntil = 0;
    everyPressUntil = 0;
  };
}
