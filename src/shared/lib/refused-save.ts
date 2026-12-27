/** A change that broke a rule: nothing was stored and it is never tried again. `reason` is said to the person. */
export class RefusedSaveError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}
