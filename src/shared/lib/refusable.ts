/**
 * A write inside an editor `run` that may be refused: `refuse` throws the refusal out of the
 * write (nothing was saved, so the editor stays open) and `refusedBy` recognises it again in
 * the `failed` callback. Each call makes its own error class, so two features never mix up
 * their refusals.
 */
export function refusable<Refused>(): {
  readonly refuse: (refused: Refused) => never;
  readonly refusedBy: (error: unknown) => { readonly refused: Refused } | null;
} {
  class Refusal extends Error {
    readonly refused: Refused;
    constructor(refused: Refused) {
      super('Refused');
      this.refused = refused;
    }
  }
  return {
    refuse: (refused) => {
      throw new Refusal(refused);
    },
    refusedBy: (error) => (error instanceof Refusal ? error : null),
  };
}
