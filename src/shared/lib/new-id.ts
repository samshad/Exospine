/** The one id maker: every new record id comes from here. */
export function newId(): string {
  return crypto.randomUUID();
}
