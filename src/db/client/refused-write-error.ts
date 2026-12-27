import { type Refusal, REFUSED_WRITE_TEXT } from '@/domain/refused-write';
import { RefusedSaveError } from '@/shared/lib/refused-save';

export type { Refusal, RefusedCode, RefusedItem } from '@/domain/refused-write';

/**
 * The write broke a rule and was rolled back whole. Unlike a storage failure it can never succeed,
 * so it is not tried again. Both database clients reject with it.
 */
export class RefusedWriteError extends RefusedSaveError {
  readonly kind = 'refused';
  readonly refused: Refusal;

  constructor(refused: Refusal) {
    super(REFUSED_WRITE_TEXT[refused.code]);
    this.refused = refused;
  }
}
