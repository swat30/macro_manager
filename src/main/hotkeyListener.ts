import { globalShortcut } from 'electron';
import { EventEmitter } from 'events';
import { Macro, KeyName } from '../shared/types';

/**
 * Registers each enabled macro's chord with Electron's globalShortcut.
 * globalShortcut both detects registration conflicts (another app/OS already
 * owns the chord) and swallows the keystroke from the focused app on fire —
 * see PRD §9.9 for why this was chosen over a raw uiohook hook for v1.
 */
export class HotkeyListener extends EventEmitter {
  private registered = new Map<string, string>(); // electron accelerator -> macro id

  /** Re-registers all chords from scratch. Call on macro store load/reload. */
  setMacros(macros: Macro[]): void {
    globalShortcut.unregisterAll();
    this.registered.clear();

    for (const macro of macros) {
      if (!macro.enabled) continue;
      const accelerator = toAccelerator(macro.trigger.keys);
      if (!accelerator) {
        this.emit('warning', `Macro "${macro.name}": trigger has no non-modifier key, skipped.`);
        continue;
      }

      const ok = globalShortcut.register(accelerator, () => {
        this.emit('trigger', macro.id);
      });

      if (!ok) {
        this.emit(
          'warning',
          `Macro "${macro.name}": failed to register chord ${accelerator} — likely already owned by another app or the OS.`
        );
        continue;
      }

      this.registered.set(accelerator, macro.id);
    }
  }

  dispose(): void {
    globalShortcut.unregisterAll();
    this.registered.clear();
  }
}

const MODIFIER_TO_ACCELERATOR: Record<string, string> = {
  Ctrl: 'Control',
  Alt: 'Alt',
  Shift: 'Shift',
  Meta: 'Super', // Electron's accelerator syntax: CommandOrControl/Super covers Win/Cmd; Super works cross-platform here.
};

/** Converts our canonical key list into an Electron accelerator string, e.g. ["Ctrl","Shift","M"] -> "Control+Shift+M". */
function toAccelerator(keys: KeyName[]): string | null {
  const modifiers: string[] = [];
  const mainKeys: string[] = [];

  for (const key of keys) {
    if (key in MODIFIER_TO_ACCELERATOR) {
      modifiers.push(MODIFIER_TO_ACCELERATOR[key]);
    } else {
      mainKeys.push(key);
    }
  }

  if (mainKeys.length !== 1) return null; // require exactly one non-modifier key
  return [...modifiers, mainKeys[0]].join('+');
}
