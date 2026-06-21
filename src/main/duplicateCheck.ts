import { Macro } from '../shared/types';
import { normalizeChord } from './chord';

/**
 * Implements the duplicate-chord collision rule from macro-schema-notes.md:
 * - same chord + global scope on either side -> collision
 * - same chord + same scope.match.processName -> collision
 * - same chord + different non-global app scopes -> not a collision
 * - disabled macros are excluded entirely
 */
export function findChordConflict(candidate: Macro, existing: Macro[]): Macro | null {
  if (!candidate.enabled) return null;
  const candidateChord = normalizeChord(candidate.trigger.keys);

  for (const other of existing) {
    if (other.id === candidate.id || !other.enabled) continue;
    if (normalizeChord(other.trigger.keys) !== candidateChord) continue;

    const eitherGlobal = candidate.scope.type === 'global' || other.scope.type === 'global';
    const sameApp =
      candidate.scope.type === 'app' &&
      other.scope.type === 'app' &&
      candidate.scope.match.processName.toLowerCase() === other.scope.match.processName.toLowerCase();

    if (eitherGlobal || sameApp) return other;
  }

  return null;
}
