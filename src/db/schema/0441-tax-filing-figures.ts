import type { Migration } from './migrate';

/**
 * The figures a Tax Filing was filed with, as a JSON list (ADR 0054). Additive: it joins the
 * `tax_filings` table 0440 made; null when they are not known, as for every filing from before.
 */
export const migration0441TaxFilingFigures: Migration = {
  id: '0441-tax-filing-figures',
  statements: [`ALTER TABLE tax_filings ADD COLUMN filed_figures TEXT`],
};
