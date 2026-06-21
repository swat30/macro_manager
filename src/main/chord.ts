import { KeyName } from '../shared/types';

/** Order-independent normalization for comparing chords, e.g. for duplicate detection. */
export function normalizeChord(keys: KeyName[]): string {
  return [...keys].map((k) => k.toLowerCase()).sort().join('+');
}
