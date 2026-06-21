import activeWin from 'active-win';
import { Scope } from '../shared/types';

/** Loose process-name comparison: case-insensitive, .exe-suffix-insensitive. */
function normalizeProcessName(name: string): string {
  return name.toLowerCase().replace(/\.exe$/, '');
}

export async function matchesScope(scope: Scope): Promise<boolean> {
  if (scope.type === 'global') return true;
  const active = await activeWin();
  if (!active) return false;
  return normalizeProcessName(active.owner.name) === normalizeProcessName(scope.match.processName);
}
