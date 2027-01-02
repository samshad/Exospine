// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  missingFromSamples,
  type SampleFacts,
  samplesOfToday,
  type TodayFacts,
} from './format-sample-rule';

const TODAY: TodayFacts = {
  migrations: ['0001-a', '0002-b', '0003-c'],
  backupFormatVersion: 1,
  reportStateVersion: 1,
  databaseVersion: 1,
};

function sample(over: Partial<SampleFacts> = {}): SampleFacts {
  return {
    folder: 'data-3',
    migrations: ['0001-a', '0002-b', '0003-c'],
    backupFormatVersion: 1,
    reportVersions: [1],
    databaseVersion: 1,
    ...over,
  };
}

describe('when a new data sample is needed', () => {
  it('is content with a sample of today, in any id order and any folder', () => {
    const shuffled = sample({ folder: 'other', migrations: ['0003-c', '0001-a', '0002-b'] });
    expect(missingFromSamples([shuffled], TODAY)).toEqual([]);
    expect(samplesOfToday([shuffled], TODAY)).toEqual([shuffled]);
  });

  it.each([
    ['the last id', ['0001-a', '0002-b'], '0003-c'],
    ['an id in the middle', ['0001-a', '0003-c'], '0002-b'],
  ])('names %s that the closest sample lacks', (_, migrations, lacking) => {
    const far = sample({ folder: 'far', migrations: ['0001-a'] });
    const close = sample({ folder: 'close', migrations });
    const missing = missingFromSamples([far, close], TODAY);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain('The closest is close.');
    expect(missing[0]).toContain(`It lacks: ${lacking}.`);
    expect(samplesOfToday([far, close], TODAY)).toEqual([]);
  });

  it('does not take a sample with an extra id', () => {
    const extra = sample({ migrations: [...TODAY.migrations, '0004-d'] });
    const missing = missingFromSamples([extra], TODAY);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain('It has ids that the app does not: 0004-d.');
    expect(samplesOfToday([extra], TODAY)).toEqual([]);
  });

  it('names every id when there is no sample at all', () => {
    const missing = missingFromSamples([], TODAY);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain('0001-a, 0002-b, 0003-c');
  });

  it.each([
    ['CUSTOM_REPORT_STATE_VERSION', { reportStateVersion: 2 }],
    ['BACKUP_FORMAT_VERSION', { backupFormatVersion: 2 }],
    ['FORMAT_VERSION', { databaseVersion: 2 }],
  ])('names %s when it goes up', (name, raised) => {
    const missing = missingFromSamples([sample()], { ...TODAY, ...raised });
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain(`today's ${name}.`);
    expect(missing[0]).toContain('data-3-report-2');
  });

  it.each([
    ['no saved report', []],
    ['one old saved report', [2, 1]],
  ])('does not take a sample with %s', (_, reportVersions) => {
    const today = { ...TODAY, reportStateVersion: 2 };
    const missing = missingFromSamples([sample({ reportVersions })], today);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain('CUSTOM_REPORT_STATE_VERSION');
  });

  it('does not mind an old sample beside a good one', () => {
    const old = sample({ folder: 'old', migrations: ['0001-a'], reportVersions: [] });
    expect(missingFromSamples([old, sample()], TODAY)).toEqual([]);
  });

  it('is well again with a second sample that has the new value', () => {
    const today = { ...TODAY, reportStateVersion: 2 };
    const first = sample();
    const second = sample({ folder: 'data-3-report-2', reportVersions: [2] });
    expect(missingFromSamples([first, second], today)).toEqual([]);
    expect(samplesOfToday([first, second], today)).toEqual([second]);
  });

  it('does not add up values from two samples', () => {
    const today = { ...TODAY, backupFormatVersion: 2, databaseVersion: 2 };
    const samples = [sample({ backupFormatVersion: 2 }), sample({ databaseVersion: 2 })];
    expect(missingFromSamples(samples, today)).toHaveLength(1);
  });
});
