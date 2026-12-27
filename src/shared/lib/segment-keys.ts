/**
 * The segment a key moves to in a radio group of `count` segments: Arrow keys
 * step (wrapping), Home and End jump. Null when the key does nothing.
 */
export function nextSegmentIndex(key: string, index: number, count: number): number | null {
  const last = count - 1;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (index + last) % count;
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return null;
  }
}
