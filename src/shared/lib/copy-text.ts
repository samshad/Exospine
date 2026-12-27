/** Copies plain text with the Clipboard API; false when the browser refuses or has none. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** The toast text when the browser refuses a copy (Copy version and Copy details). */
export const COPY_FAILED_TEXT = "Couldn't copy. Try again.";
