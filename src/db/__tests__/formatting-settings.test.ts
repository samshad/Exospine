// @vitest-environment node
import {
  DEFAULT_FORMATTING_SETTINGS,
  DEFAULT_MARKS,
  type FormattingSettings,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  getFormattingSettings,
  setFormattingSettingsStatements,
} from '../repositories/settings-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;

afterEach(async () => {
  await client.close();
});

describe('formatting settings in synced_settings', () => {
  it('returns DEFAULT_FORMATTING_SETTINGS when no rows exist', async () => {
    client = await createMemoryClient();
    await migrate(client);

    expect(await getFormattingSettings(client)).toEqual(DEFAULT_FORMATTING_SETTINGS);
  });

  it('round-trips all 8 formatting settings including empty thousandsSeparator', async () => {
    client = await createMemoryClient();
    await migrate(client);

    const next: FormattingSettings = {
      customNumberFormat: true,
      thousandsSeparator: '',
      decimalSeparator: ',',
      symbolFirst: false,
      shortNumbers: 'compact',
      percentPrecision: 2,
      timeFormat: '24-hour',
      firstDayOfWeek: 1,
    };

    await client.transaction(setFormattingSettingsStatements(next, utcMillis(1000)));
    expect(await getFormattingSettings(client)).toEqual({
      ...next,
      olderTypedMarks: DEFAULT_MARKS,
    });
  });

  it('falls back to defaults for corrupt stored values', async () => {
    client = await createMemoryClient();
    await migrate(client);

    await client.transaction([
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('percentPrecision', '9', 1)",
        params: [],
      },
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('firstDayOfWeek', '99', 1)",
        params: [],
      },
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('decimalSeparator', '', 1)",
        params: [],
      },
    ]);

    expect(await getFormattingSettings(client)).toEqual(DEFAULT_FORMATTING_SETTINGS);
  });
});
