/** Input types that are pressed or picked, not typed in. */
const NOT_TYPED = new Set('button checkbox color file image radio range reset submit'.split(' '));

/** Whether a person types text in `target`. */
export function isTypingField(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !NOT_TYPED.has(target.type);
  return (
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}
