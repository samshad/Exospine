/** The text with every character that means something in a pattern escaped, the backslash too. */
export const escapePattern = (text: string): string => text.replace(/[$+.()|*?^[\]{}\\]/g, '\\$&');
