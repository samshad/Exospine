import type { BackupCustomCurrencyRow, BackupData } from '../snapshot/backup-row-schemas';
import { canonicalizeBackupData } from '../snapshot/backup-schema';
import { derivedCurrencyId } from './derived-ids';
import type { DeviceFile } from './device-file';
import { mapFields, mapJsonFields } from './json-fields';
import { collectMarkers } from './markers';
import { changesFrom, mergeData, type MergeResult } from './merge';

/** A Device file with its Device's name. */
export interface NamedFile extends DeviceFile {
  readonly device: string;
}

/** One code with different decimals: nothing is merged, so that no amount is misread. */
export interface CurrencyClash {
  readonly kind: 'currency-clash';
  readonly code: string;
  readonly devices: readonly [string, string];
}

interface Side {
  readonly device: string;
  readonly data: BackupData;
}

/** A code as it is compared: the SQL twin is `spelled` in `custom-currency-repository.ts`. */
const spelled = (code: string): string => code.trim().toUpperCase();

/** The codes that rows use: the twin of `currencyUses` in `custom-currency-repository.ts`. */
function usedCodes(data: BackupData): ReadonlySet<string> {
  const used = new Set<string>();
  const collect = (key: string, field: unknown): undefined => {
    if ((key === 'currency' || key === 'equivalent_currency') && typeof field === 'string') {
      used.add(spelled(field));
    }
  };
  const rows = [data.accounts, data.entries, data.goals, data.budgets, data.loans];
  mapFields([...rows, data.recently_deleted], collect);
  for (const item of data.recently_deleted) mapJsonFields(item.rows_json, collect);
  for (const filing of data.tax_filings) mapJsonFields(filing.filed_figures ?? '', collect);
  for (const setting of data.synced_settings) {
    if (setting.key === 'mainCurrency') used.add(spelled(setting.value));
  }
  return used;
}

/** The newer edit first; a tie goes by the texts, so that the order of the sides never matters. */
const newerFirst = (a: BackupCustomCurrencyRow, b: BackupCustomCurrencyRow): number => {
  if (a.updated_at !== b.updated_at) return b.updated_at - a.updated_at;
  const [left, right] = [a, b].map((row) =>
    canonicalizeBackupData([row.name, row.symbol, row.id, row.code]),
  );
  return (left ?? '') > (right ?? '') ? -1 : 1;
};

/**
 * The currencies of `data`, with every one that a kept row still uses and `data` lacks: it was
 * deleted, or its id now holds another code. Then it gets an id worked out from both, so that no
 * two rows have one id. It is stamped past its markers, so that it stays.
 */
export function keptUsed(
  data: BackupData,
  sides: readonly Pick<Side, 'data'>[],
): BackupCustomCurrencyRow[] {
  const markers = collectMarkers([data]);
  const used = usedCodes(data);
  const live = new Set(data.custom_currencies.map((row) => spelled(row.code)));
  const holders = new Map(data.custom_currencies.map((row) => [row.id, spelled(row.code)]));
  const versions = sides
    .flatMap((side) => side.data.custom_currencies)
    .filter((row) => !live.has(spelled(row.code)) && used.has(spelled(row.code)))
    .sort(newerFirst);
  const seen = new Set<string>();
  const added: BackupCustomCurrencyRow[] = [];
  for (const row of versions) {
    const code = spelled(row.code);
    if (seen.has(`${row.id}\n${code}`)) continue;
    seen.add(`${row.id}\n${code}`);
    let id = row.id;
    while ((holders.get(id) ?? code) !== code) id = derivedCurrencyId(id, code);
    if (holders.has(id)) continue;
    holders.set(id, code);
    const deletedAt = Math.max(
      markers.newest('custom_currencies', row.id),
      markers.newest('custom_currencies', id),
    );
    added.push({ ...row, id, updated_at: Math.max(row.updated_at, deletedAt + 1) });
  }
  return [...data.custom_currencies, ...added];
}

/** The first code that stands for two numbers of decimals, among rows kept or in use. */
function clashOf(
  rows: readonly BackupCustomCurrencyRow[],
  sides: readonly Side[],
): CurrencyClash | null {
  const codes = [...new Set(rows.map((row) => spelled(row.code)))].sort();
  const held = sides
    .flatMap(({ device, data }) => {
      const used = usedCodes(data);
      return data.custom_currencies.map((row) => ({
        device,
        code: spelled(row.code),
        exponent: row.exponent,
        used: used.has(spelled(row.code)),
      }));
    })
    .sort((a, b) =>
      a.device === b.device ? a.exponent - b.exponent : a.device < b.device ? -1 : 1,
    );
  for (const code of codes) {
    const kept = new Set(rows.filter((r) => spelled(r.code) === code).map((r) => r.exponent));
    const here = held.filter((h) => h.code === code);
    // Also a version that loses, if its Device has amounts written with its decimals.
    const misread = here.some((h) => h.used && !kept.has(h.exponent));
    if (kept.size < 2 && !misread) continue;
    const first = here[0];
    const second = here.find((h) => h.exponent !== first?.exponent) ?? first;
    return {
      kind: 'currency-clash',
      code,
      devices: [first?.device ?? '', second?.device ?? ''],
    };
  }
  return null;
}

/** One row for each code: the smaller id, with the name and symbol of the newer edit. */
function oneForEachCode(rows: readonly BackupCustomCurrencyRow[]): BackupCustomCurrencyRow[] {
  const groups = new Map<string, BackupCustomCurrencyRow[]>();
  for (const row of rows) {
    groups.set(spelled(row.code), [...(groups.get(spelled(row.code)) ?? []), row]);
  }
  return [...groups.values()].flatMap((group) => {
    const kept = [...group].sort((a, b) => (a.id < b.id ? -1 : 1))[0];
    const newest = [...group].sort(newerFirst)[0];
    if (kept === undefined || newest === undefined) return [];
    const { name, symbol, updated_at: at } = newest;
    // Two newest edits that differ: 1 ms more, so that the choice beats both from now on.
    const tie = group.some(
      (row) => row.updated_at === at && (row.name !== name || row.symbol !== symbol),
    );
    return [{ ...kept, name, symbol, updated_at: tie ? at + 1 : at }];
  });
}

/**
 * Makes the Custom Currencies of a merge fit for writing: no two rows with one code. A row that
 * goes for another of its code gets no marker, since every Device reaches the same answer.
 * `sides`: this Device first, then the files.
 */
export function settleCurrencies(
  local: BackupData,
  plan: MergeResult,
  sides: readonly Side[],
): MergeResult | CurrencyClash {
  const rows = keptUsed(plan.data, sides);
  const clash = clashOf(rows, sides);
  if (clash !== null) return clash;
  return changesFrom(local, { ...plan.data, custom_currencies: oneForEachCode(rows) });
}

/** `mergeData` and then the currency rules. `here` is this Device's name. */
export function mergeDevices(
  local: BackupData,
  files: readonly NamedFile[],
  autoMade: ReadonlySet<string>,
  here: string,
): MergeResult | CurrencyClash {
  const plan = mergeData(local, files, autoMade);
  return settleCurrencies(local, plan, [{ device: here, data: local }, ...files]);
}
