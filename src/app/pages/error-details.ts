import { VERSION_AND_BUILD } from '@/shared/lib/app-version';
import { copyText } from '@/shared/lib/copy-text';
import { deviceNowIso } from '@/shared/lib/device-clock';

/** The message then the stack for an Error (the stack alone when it already starts with the message), else the value as text. */
export function errorText(error: unknown): string {
  if (error instanceof Error) {
    const { message, stack } = error;
    if (!stack) return message;
    return stack.includes(message) ? stack : `${message}\n${stack}`;
  }
  return String(error);
}

/** The labelled lines a person pastes into a bug report. No ledger data. */
export function detailsText(
  error: unknown,
  at: { now: string; address: string; userAgent: string },
): string {
  return [
    `Exospine ${VERSION_AND_BUILD}`,
    `Time: ${at.now}`,
    `Page: ${at.address}`,
    `Browser: ${at.userAgent}`,
    `Error: ${errorText(error)}`,
  ].join('\n');
}

/** Copies the details of `error`; false when the browser refuses. */
export function copyDetails(error: unknown): Promise<boolean> {
  return copyText(
    detailsText(error, {
      now: deviceNowIso(),
      address: location.pathname + location.search,
      userAgent: navigator.userAgent,
    }),
  );
}
