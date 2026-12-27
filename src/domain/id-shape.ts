const ID_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;

/** Letters, digits, `-` and `_`, 1 to 64 characters: the shape every text id must have. */
export function hasIdShape(text: string): boolean {
  return ID_SHAPE.test(text);
}
