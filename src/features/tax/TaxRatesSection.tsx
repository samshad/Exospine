import { TaxRatesView } from './components/TaxRatesView';
import { useTaxRatesSection } from './hooks/use-tax-rates-section';

/** The Tax Rates list for the Settings Tax card: calls the Container hook and hands it to the View. */
export function TaxRatesSection() {
  return <TaxRatesView section={useTaxRatesSection()} />;
}
