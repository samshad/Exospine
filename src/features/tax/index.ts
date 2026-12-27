/**
 * Public API of the `tax` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import { lazyNamed } from '@/shared/lib/lazy-page';

/** The Tax Rates list of the Settings Tax card; render it inside `Suspense` (blank fallback). */
export const TaxRatesSection = lazyNamed(() => import('./TaxRatesSection'), 'TaxRatesSection');

/** The Add / Edit Tax Rate editor; render it inside `Suspense` (blank fallback). */
export const TaxRateEditor = lazyNamed(() => import('./TaxRateEditor'), 'TaxRateEditor');

/** The filing section of the Tax Report; render it inside `Suspense` (blank fallback). */
export const FilingSection = lazyNamed(() => import('./FilingSection'), 'FilingSection');

/** The Tax Chip of Overview; render it inside `Suspense` (blank fallback). */
export const TaxChip = lazyNamed(() => import('./TaxChip'), 'TaxChip');
