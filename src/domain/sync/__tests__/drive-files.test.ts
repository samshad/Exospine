// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { utcMillis } from '../../dates/instant';
import {
  EPOCH_FILE_NAME,
  cutPropertyValue,
  deviceFileName,
  deviceFileProperties,
  readDriveName,
  removedFileName,
  safetyBackupFileName,
  schemaVersionOf,
} from '../drive-files';

function utf8Bytes(s: string): number {
  let bytes = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    bytes += cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
  }
  return bytes;
}

function hasNoLoneSurrogates(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
}

describe('drive-files: names', () => {
  it('parses all four Drive file kinds and round-trips builders', () => {
    const dev = deviceFileName('dev-abc_123');
    expect(dev).toBe('v1-device-dev-abc_123.json');
    expect(readDriveName(dev)).toEqual({ kind: 'device', deviceId: 'dev-abc_123' });

    expect(EPOCH_FILE_NAME).toBe('v1-epoch.json');
    expect(readDriveName(EPOCH_FILE_NAME)).toEqual({ kind: 'epoch' });

    const rem = removedFileName('dev-99');
    expect(rem).toBe('v1-removed-dev-99.json');
    expect(readDriveName(rem)).toEqual({ kind: 'removed', deviceId: 'dev-99' });

    const at = utcMillis(Date.UTC(2026, 11, 29, 10, 15, 30));
    const safety = safetyBackupFileName(at, 'bak-1');
    expect(safety).toBe('v1-backup-safety-20261229T101530Z-bak-1.json');
    expect(readDriveName(safety)).toEqual({
      kind: 'safety-backup',
      takenAt: '20261229T101530Z',
      id: 'bak-1',
    });
  });

  it('returns null for unknown or malformed Drive file names', () => {
    expect(readDriveName('v1-mcp-inbox-1.json')).toBeNull();
    expect(readDriveName('v2-device-abc.json')).toBeNull();
    expect(readDriveName('v1-device-.json')).toBeNull();
    expect(readDriveName('v1-removed-.json')).toBeNull();
    expect(readDriveName('v1-epoch-extra.json')).toBeNull();
    expect(readDriveName('v1-backup-safety-not-a-date-1.json')).toBeNull();
    expect(readDriveName('notes.txt')).toBeNull();
  });
});

describe('drive-files: properties & UTF-8 truncation', () => {
  it('truncates ASCII values so key + value fits within 124 UTF-8 bytes', () => {
    const key = 'deviceName';
    const raw = 'A'.repeat(200);
    const cut = cutPropertyValue(key, raw);
    expect(utf8Bytes(key) + utf8Bytes(cut)).toBe(124);
    expect(cut).toBe('A'.repeat(114));
  });

  it('truncates multibyte UTF-8 and emoji at whole character boundaries without lone surrogates', () => {
    const key = 'deviceName'; // 10 bytes -> 114 bytes left
    // 4-byte emoji: 28 * 4 = 112 bytes; 29th would be 116 bytes (> 114)
    const emojis = '🚀'.repeat(40);
    const cutEmoji = cutPropertyValue(key, emojis);
    expect(utf8Bytes(key) + utf8Bytes(cutEmoji)).toBeLessThanOrEqual(124);
    expect(cutEmoji).toBe('🚀'.repeat(28));
    expect(hasNoLoneSurrogates(cutEmoji)).toBe(true);

    // 3-byte CJK: 38 * 3 = 114 bytes exact
    const cjk = '漢'.repeat(50);
    const cutCjk = cutPropertyValue(key, cjk);
    expect(utf8Bytes(key) + utf8Bytes(cutCjk)).toBe(124);
    expect(cutCjk).toBe('漢'.repeat(38));

    // 2-byte accented characters preceded by 1 ASCII byte: 1 + 56 * 2 = 113 bytes
    const accented = 'a' + 'é'.repeat(70);
    const cutAcc = cutPropertyValue(key, accented);
    expect(utf8Bytes(key) + utf8Bytes(cutAcc)).toBe(123);
    expect(cutAcc).toBe('a' + 'é'.repeat(56));
  });

  it('computes schemaVersionOf and builds deviceFileProperties', () => {
    expect(schemaVersionOf([])).toBe(0);
    expect(schemaVersionOf(['0001-init', '0520-sync-state', '0042-budgets'])).toBe(520);

    const withoutRestore = deviceFileProperties({
      formatVersion: 1,
      migrations: ['0001-init', '0520-sync-state'],
      deviceName: 'Chrome on Windows',
      epoch: 0,
      restoreId: null,
    });
    expect(withoutRestore).toEqual({
      formatVersion: '1',
      schemaVersion: '520',
      deviceName: 'Chrome on Windows',
      epoch: '0',
    });
    expect('restoreId' in withoutRestore).toBe(false);

    const withRestore = deviceFileProperties({
      formatVersion: 1,
      migrations: ['0520-sync-state'],
      deviceName: '🚀'.repeat(40),
      epoch: 3,
      restoreId: 'r-99',
    });
    expect(withRestore.restoreId).toBe('r-99');
    expect(withRestore.epoch).toBe('3');
    expect(utf8Bytes('deviceName') + utf8Bytes(withRestore.deviceName ?? '')).toBeLessThanOrEqual(
      124,
    );
  });
});
