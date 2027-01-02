/**
 * When the stored data changes, a new format-1 sample is needed (#969). The stored data changes
 * through a migration, or through one of the three versions that a stored shape carries.
 */
export interface SampleFacts {
  readonly folder: string;
  /** The migration ids that the sample's database had. */
  readonly migrations: readonly string[];
  /** `formatVersion` of the sample Backup. */
  readonly backupFormatVersion: number;
  /** The `version` of each saved report's `filter`. */
  readonly reportVersions: readonly number[];
  /** `PRAGMA user_version` of the sample database, before any migration. */
  readonly databaseVersion: number;
}

export interface TodayFacts {
  readonly migrations: readonly string[];
  readonly backupFormatVersion: number;
  readonly reportStateVersion: number;
  readonly databaseVersion: number;
}

function without(ids: readonly string[], other: readonly string[]): string[] {
  return ids.filter((id) => !other.includes(id));
}

function hasTodaysMigrations(sample: SampleFacts, today: TodayFacts): boolean {
  return (
    without(today.migrations, sample.migrations).length === 0 &&
    without(sample.migrations, today.migrations).length === 0
  );
}

/** The names of the constants whose value of today the sample does not carry. */
function staleConstants(sample: SampleFacts, today: TodayFacts): string[] {
  const reportsAreCurrent =
    sample.reportVersions.length > 0 &&
    sample.reportVersions.every((version) => version === today.reportStateVersion);
  return [
    ...(reportsAreCurrent ? [] : ['CUSTOM_REPORT_STATE_VERSION']),
    ...(sample.backupFormatVersion === today.backupFormatVersion ? [] : ['BACKUP_FORMAT_VERSION']),
    ...(sample.databaseVersion === today.databaseVersion ? [] : ['FORMAT_VERSION']),
  ];
}

/** The samples that have today's migrations and all three values of today. */
export function samplesOfToday(samples: readonly SampleFacts[], today: TodayFacts): SampleFacts[] {
  return samples.filter(
    (sample) => hasTodaysMigrations(sample, today) && staleConstants(sample, today).length === 0,
  );
}

export function hasSampleOfTodaysMigrations(
  samples: readonly SampleFacts[],
  today: TodayFacts,
): boolean {
  return samples.some((sample) => hasTodaysMigrations(sample, today));
}

function missingMigrations(samples: readonly SampleFacts[], today: TodayFacts): string {
  const distance = (sample: SampleFacts): number =>
    without(today.migrations, sample.migrations).length +
    without(sample.migrations, today.migrations).length;
  const closest = [...samples].sort((a, b) => distance(a) - distance(b))[0];
  const start = 'Commit a new format-1 sample: none has the migrations of today.';
  if (closest === undefined) {
    return `${start} There is no sample, so all are lacking: ${today.migrations.join(', ')}.`;
  }
  const lacks = without(today.migrations, closest.migrations);
  const extra = without(closest.migrations, today.migrations);
  return [
    `${start} The closest is ${closest.folder}.`,
    ...(lacks.length > 0 ? [`It lacks: ${lacks.join(', ')}.`] : []),
    ...(extra.length > 0 ? [`It has ids that the app does not: ${extra.join(', ')}.`] : []),
  ].join(' ');
}

/** Says what is missing from the samples. An empty list means all is well. */
export function missingFromSamples(samples: readonly SampleFacts[], today: TodayFacts): string[] {
  const current = samples.filter((sample) => hasTodaysMigrations(sample, today));
  if (current.length === 0) return [missingMigrations(samples, today)];
  // Report the sample that comes closest to carrying all three values.
  const stale = current
    .map((sample) => staleConstants(sample, today))
    .sort((a, b) => a.length - b.length)[0];
  const otherFolder = `data-${String(today.migrations.length)}-report-2`;
  return (stale ?? []).map(
    (name) =>
      `No sample of today's migrations carries today's ${name}. ` +
      `Add a sample in a folder with another name, such as ${otherFolder}.`,
  );
}
