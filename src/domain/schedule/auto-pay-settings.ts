export interface AutoPaySettings {
  readonly upcoming: boolean;
  readonly repeating: boolean;
  readonly subscriptions: boolean;
  readonly originalDay: boolean;
}

/**
 * Subscriptions pay themselves out of the box; the rest wait for a person (02 §2.17).
 * An auto-paid Entry keeps its Due date (ADR 0050).
 */
export const DEFAULT_AUTO_PAY_SETTINGS: AutoPaySettings = {
  upcoming: false,
  repeating: false,
  subscriptions: true,
  originalDay: true,
};
