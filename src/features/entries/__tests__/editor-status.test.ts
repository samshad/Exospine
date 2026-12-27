import { describe, expect, it } from 'vitest';

import { editorStatus } from '../model/query-status';

describe('editorStatus', () => {
  it('passes loading and error through', () => {
    expect(editorStatus('loading', true)).toBe('loading');
    expect(editorStatus('error', true)).toBe('error');
  });
  it('is ready only with a currency to use', () => {
    expect(editorStatus('ready', true)).toBe('ready');
  });
  it('is an error when everything loaded but no currency can be found', () => {
    expect(editorStatus('ready', false)).toBe('error');
  });
});
