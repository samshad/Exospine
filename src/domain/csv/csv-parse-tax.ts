import type { Direction } from '../entries/entry-facts';
import { equivalentProblem } from '../entries/equivalent';
import { parseCurrencyCode, type CurrencyCode } from '../money/currency-code';
import type { CurrencyRegistry } from '../money/currency-registry';
import type { MinorUnits, Money } from '../money/money';
import { err, ok, type Result } from '../result';
import { inclusiveTax } from '../tax/inclusive-tax';
import { type TaxFieldsProblem, validateTaxFields } from '../tax/tax-fields';
import { parseTaxRate, type TaxRate } from '../tax/tax-rate';
import { parseCsvAmount, readCsvAmount, UNPARSED_AMOUNT_TEXT } from './csv-amount';
import type { BankColumnMap, CsvFormat } from './csv-detect';
import {
  parseBankDirection,
  parseBoolFlag,
  parseImportDirection,
  type CellReader,
} from './csv-parse-helpers';

export interface ParsedTaxFields {
  readonly taxLabel: string | null;
  readonly taxRate: TaxRate | null;
  readonly taxAmount: MinorUnits | null;
  readonly taxIsManual: boolean;
}

export function validateStrictCurrency(
  raw: string,
  registry: CurrencyRegistry,
): Result<CurrencyCode | null, string> {
  if (raw === '') return ok(null);
  const code = parseCurrencyCode(raw);
  if (!code.ok) return err(`Unknown currency: ${raw}`);
  const found = registry.find(code.value);
  if (!found.ok) return err(`Unknown currency: ${raw}`);
  return ok(code.value);
}

const TAX_FIELD_TEXT: Record<TaxFieldsProblem, string> = {
  'tax-exceeds-amount': 'Tax is larger than the amount',
  'rate-without-amount': 'Tax rate without a tax amount',
  'amount-without-rate': 'Tax amount without a rate and not hand-entered',
};

export function parseTaxFields(input: {
  format: CsvFormat;
  entryAmount: MinorUnits | null;
  currency: CurrencyCode | null;
  decimalComma: boolean;
  registry: CurrencyRegistry;
  reader: CellReader;
}): Result<ParsedTaxFields, string> {
  const { format, entryAmount, currency, decimalComma, registry, reader } = input;
  const isPreV1 = format === 'pre-v1';
  const rawLabel = reader.getAlias('tax_label');
  const rawRate = isPreV1 ? reader.getAlias('hst_rate', 'tax_rate') : reader.getAlias('tax_rate');
  const rawAmt = isPreV1
    ? reader.getAlias('hst_amount', 'tax_amount')
    : reader.getAlias('tax_amount');
  const rawManual = isPreV1
    ? reader.getAlias('hst_manual', 'tax_manual')
    : reader.getAlias('tax_manual');

  const hasPreV1Tax = isPreV1 && (rawRate !== '' || rawAmt !== '' || rawManual !== '');
  const taxLabel = rawLabel !== '' ? rawLabel : hasPreV1Tax ? 'HST' : null;
  const taxIsManual = parseBoolFlag(rawManual);

  let taxRate: TaxRate | null = null;
  if (rawRate !== '') {
    const r = parseTaxRate(rawRate);
    if (!r.ok) return err(`Unreadable tax_rate: ${rawRate}`);
    taxRate = r.value;
  }

  // Tax money waits, as the amount does, until the row's currency is known.
  if (entryAmount === null) return ok({ taxLabel, taxRate, taxAmount: null, taxIsManual });

  let taxAmount: MinorUnits | null = null;
  if (rawAmt !== '') {
    const mapped = format === 'bank';
    // The row's currency decides a bare symbol.
    const options = { currency, defaultCurrency: currency, decimalComma, registry, mapped };
    const a = parseCsvAmount(rawAmt, options);
    if (!a.ok) return err(`Unreadable tax_amount: ${a.error}`);
    taxAmount = a.value.amount;
  } else if (isPreV1 && taxRate !== null) {
    taxAmount = inclusiveTax(entryAmount, taxRate);
  }

  // A pre-v1 rate always gets a computed amount above, so the rate check never fires for it.
  const checked = validateTaxFields({ amount: entryAmount, taxRate, taxAmount, taxIsManual });
  if (!checked.ok) return err(TAX_FIELD_TEXT[checked.error]);

  return ok({ taxLabel, taxRate, taxAmount, taxIsManual });
}

export function parseEquivalentFields(input: {
  format: CsvFormat;
  entryCurrency: CurrencyCode | null;
  decimalComma: boolean;
  registry: CurrencyRegistry;
  reader: CellReader;
}): Result<
  { equivalentAmount: MinorUnits | null; equivalentCurrency: CurrencyCode | null },
  string
> {
  const { format, entryCurrency, decimalComma, registry, reader } = input;
  // Read with the amount, once the row's currency is known.
  if (entryCurrency === null) return ok({ equivalentAmount: null, equivalentCurrency: null });
  if (format === 'pre-v1') {
    const cadRaw = reader.getAlias('cad_value');
    if (cadRaw === '' || entryCurrency === 'CAD') {
      return ok({ equivalentAmount: null, equivalentCurrency: null });
    }
    const cadCode = 'CAD' as CurrencyCode;
    const options = { currency: cadCode, defaultCurrency: cadCode, decimalComma, registry };
    const parsed = parseCsvAmount(cadRaw, options);
    if (!parsed.ok) return err(`Unreadable cad_value: ${parsed.error}`);
    return ok(keptEquivalent({ amount: parsed.value.amount, currency: cadCode }, entryCurrency));
  }

  const rawAmt = reader.getAlias('equivalent_amount');
  const rawCur = reader.getAlias('equivalent_currency');
  if (rawAmt === '' && rawCur === '') {
    return ok({ equivalentAmount: null, equivalentCurrency: null });
  }
  if (rawAmt === '' || rawCur === '') {
    return err('Incomplete equivalent amount');
  }
  const curRes = validateStrictCurrency(rawCur, registry);
  if (!curRes.ok || !curRes.value) return err(`Unknown equivalent currency: ${rawCur}`);
  const amtRes = parseCsvAmount(rawAmt, {
    currency: curRes.value,
    defaultCurrency: curRes.value,
    decimalComma,
    registry,
    mapped: format === 'bank',
  });
  if (!amtRes.ok) return err(`Unreadable equivalent_amount: ${amtRes.error}`);
  return ok(keptEquivalent({ amount: amtRes.value.amount, currency: curRes.value }, entryCurrency));
}

/** An Equivalent that cannot be right is left out, and the row is saved without it. */
function keptEquivalent(equivalent: Money, entryCurrency: CurrencyCode) {
  if (equivalentProblem(equivalent, entryCurrency) !== null) {
    return { equivalentAmount: null, equivalentCurrency: null };
  }
  return { equivalentAmount: equivalent.amount, equivalentCurrency: equivalent.currency };
}

export function parseBankAmountAndDirection(input: {
  bankMap: BankColumnMap;
  reader: CellReader;
  colCurrency: CurrencyCode | null;
  defaultCurrency: CurrencyCode | null;
  registry: CurrencyRegistry;
}): Result<
  { amount: MinorUnits | null; direction: Direction; currency: CurrencyCode | null },
  string
> {
  const { bankMap, reader, colCurrency, defaultCurrency, registry } = input;
  const parseAmt = (raw: string) =>
    readCsvAmount(raw, {
      currency: colCurrency,
      defaultCurrency: colCurrency ?? defaultCurrency,
      decimalComma: bankMap.decimalComma,
      registry,
      mapped: true,
    });

  if (bankMap.amountMode === 'split') {
    const rawDebit = reader.getExact(bankMap.debitColumn);
    const rawCredit = reader.getExact(bankMap.creditColumn);
    // A CR in the debit column, or a DR in the credit one, says two things.
    const against = (marked: Direction | undefined, column: Direction) =>
      marked !== undefined && marked !== column;
    const d = rawDebit !== '' ? parseAmt(rawDebit) : null;
    const c = rawCredit !== '' ? parseAmt(rawCredit) : null;
    if (d?.ok && c?.ok && !d.value.isZero && !c.value.isZero) {
      return err('Both debit and credit have amounts');
    }
    if (d) {
      if (!d.ok) return err(d.error);
      if (!d.value.isZero || rawCredit === '') {
        if (against(d.value.markedDirection, 'outflow')) {
          return err(`Unreadable direction: ${rawDebit}`);
        }
        return ok({ amount: d.value.amount, direction: 'outflow', currency: d.value.currency });
      }
    }
    if (c) {
      if (!c.ok) return err(c.error);
      if (against(c.value.markedDirection, 'inflow')) {
        return err(`Unreadable direction: ${rawCredit}`);
      }
      return ok({ amount: c.value.amount, direction: 'inflow', currency: c.value.currency });
    }
    return err(UNPARSED_AMOUNT_TEXT);
  }

  const rawAmount = reader.getExact(bankMap.amountColumn);
  const parsed = parseAmt(rawAmount);
  if (!parsed.ok) return err(parsed.error);

  const dirRes = parseBankDirection(reader.getExact(bankMap.directionColumn));
  if (!dirRes.ok) return err(dirRes.error);
  const marked = parsed.value.markedDirection;
  if (marked && dirRes.value && marked !== dirRes.value) {
    return err(`Unreadable direction: ${rawAmount}`);
  }
  // A blank cell beside a plain amount does not say which way the money went.
  const unsigned = !marked && !parsed.value.isNegative && !parsed.value.isZero;
  if (bankMap.directionColumn !== null && dirRes.value === null && unsigned) {
    return err('The direction is blank and the amount has no minus sign');
  }
  // "Money out" turns both signs. It never turns a row of a Direction column, or a zero.
  const turned =
    bankMap.directionColumn === null && bankMap.unsignedAs === 'outflow' && !parsed.value.isZero;
  const direction: Direction =
    marked ?? dirRes.value ?? (parsed.value.isNegative === turned ? 'inflow' : 'outflow');
  return ok({ amount: parsed.value.amount, direction, currency: parsed.value.currency });
}

export function parseStandardAmountAndDirection(input: {
  reader: CellReader;
  colCurrency: CurrencyCode | null;
  defaultCurrency: CurrencyCode | null;
  decimalComma: boolean;
  registry: CurrencyRegistry;
}): Result<
  { amount: MinorUnits | null; direction: Direction; currency: CurrencyCode | null },
  string
> {
  const { reader, colCurrency, defaultCurrency, decimalComma, registry } = input;
  const amtRes = readCsvAmount(reader.getAlias('amount'), {
    currency: colCurrency,
    defaultCurrency: colCurrency ?? defaultCurrency,
    decimalComma,
    registry,
  });
  if (!amtRes.ok) return err(amtRes.error);

  const dirRes = parseImportDirection(reader.getAlias('direction'));
  if (!dirRes.ok) return err(dirRes.error);

  let direction: Direction;
  if (dirRes.value !== null) direction = dirRes.value;
  else if (amtRes.value.isNegative) direction = 'outflow';
  else if (amtRes.value.isZero) {
    direction = parseBoolFlag(reader.getAlias('income')) ? 'inflow' : 'outflow';
  } else {
    direction = 'inflow';
  }
  return ok({ amount: amtRes.value.amount, direction, currency: amtRes.value.currency });
}

/** The links import never keeps: a loan link (deliberate gap). Goal and Budget links are resolved against the Ledger when the plan is built. */
export function extractDroppedLinks(reader: CellReader, format: CsvFormat): string[] {
  if (format === 'bank') return [];
  return reader.getAlias('loan_id') !== '' ? ['loan_id'] : [];
}
