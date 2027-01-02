import { PACKAGE_VERSION } from '@/test/package-version';
import { describe, expect, it } from 'vitest';

import { APP_VERSION, BUILD_CODE, shownVersion, VERSION_AND_BUILD } from '../app-version';

describe('shown version', () => {
  it.each([
    ['1.5.0', '1.5'],
    ['1.10.0', '1.10'],
    ['2.0.0', '2.0'],
    ['0.1.24', '0.1.24'],
    ['1.5.10', '1.5.10'],
    ['0.2.0-dev', '0.2.0-dev'],
  ])('shows %s as %s', (version, shown) => {
    expect(shownVersion(version)).toBe(shown);
  });
});

describe('version and build code', () => {
  it('keeps the app version exactly as package.json has it, in three parts', () => {
    expect(APP_VERSION).toBe(PACKAGE_VERSION);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/);
  });

  it('has the build code dev in tests', () => {
    expect(BUILD_CODE).toBe('dev');
  });

  it('shows the short version with the build code', () => {
    expect(VERSION_AND_BUILD).toBe(`${shownVersion(PACKAGE_VERSION)} (build dev)`);
  });
});
