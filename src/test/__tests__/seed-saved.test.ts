import { describe, expect, it } from 'vitest';

import { seedSaved } from '../seed-saved';

describe('seedSaved', () => {
  it('throws for a write that was not saved', async () => {
    await expect(seedSaved(Promise.resolve({ saved: false }))).rejects.toThrow(
      'test seed was not saved',
    );
  });

  it('resolves for a saved write', async () => {
    await expect(seedSaved(Promise.resolve({ saved: true }))).resolves.toBeUndefined();
  });
});
