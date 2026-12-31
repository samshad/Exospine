import assert from 'node:assert/strict';
import { it } from 'node:test';

it('script test that fails about 1 in 10 times', () => {
  assert.ok(Math.random() > 0.1);
});
