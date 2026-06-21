import { UiohookKey, uIOhook } from 'uiohook-napi';
import { KeyName } from '../shared/types';

/**
 * Best-effort ASCII keystroke simulation. Known limitation (v1): assumes a
 * US keyboard layout and ASCII text only — no full Unicode/IME support.
 * Revisit if non-US-layout or non-ASCII macros become a real need.
 */
const NAME_TO_KEYCODE: Record<string, number> = {
  Ctrl: UiohookKey.Ctrl,
  Alt: UiohookKey.Alt,
  Shift: UiohookKey.Shift,
  Meta: UiohookKey.Meta,
  Space: UiohookKey.Space,
  Enter: UiohookKey.Enter,
  Tab: UiohookKey.Tab,
  Escape: UiohookKey.Escape,
  Backspace: UiohookKey.Backspace,
  Delete: UiohookKey.Delete,
  Up: UiohookKey.ArrowUp,
  Down: UiohookKey.ArrowDown,
  Left: UiohookKey.ArrowLeft,
  Right: UiohookKey.ArrowRight,
};

for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  NAME_TO_KEYCODE[letter] = (UiohookKey as Record<string, number>)[letter];
}
for (let i = 0; i <= 9; i++) {
  NAME_TO_KEYCODE[String(i)] = (UiohookKey as Record<string, number>)[String(i)];
}
for (let i = 1; i <= 24; i++) {
  NAME_TO_KEYCODE[`F${i}`] = (UiohookKey as Record<string, number>)[`F${i}`];
}

function keycodeFor(name: KeyName): number {
  const code = NAME_TO_KEYCODE[name];
  if (code === undefined) throw new Error(`Unknown key name "${name}" — cannot simulate.`);
  return code;
}

/** Presses and releases a combo (e.g. ["Ctrl","Shift","M"]) as a single chord. */
export function simulateCombo(keys: KeyName[]): void {
  const codes = keys.map(keycodeFor);
  for (const code of codes) uIOhook.keyToggle(code, 'down');
  for (const code of [...codes].reverse()) uIOhook.keyToggle(code, 'up');
}

/** Presses keys down and leaves them held — pair with releaseKeysHeld. For hold-toggle macros. */
export function pressKeysDown(keys: KeyName[]): void {
  for (const code of keys.map(keycodeFor)) uIOhook.keyToggle(code, 'down');
}

/** Releases keys previously held via pressKeysDown, in reverse order. */
export function releaseKeysHeld(keys: KeyName[]): void {
  for (const code of [...keys.map(keycodeFor)].reverse()) uIOhook.keyToggle(code, 'up');
}

// char -> {key name, needs shift}. ASCII-only, US layout.
const CHAR_MAP: Record<string, { key: KeyName; shift: boolean }> = {};
for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
  CHAR_MAP[letter] = { key: letter.toUpperCase(), shift: false };
  CHAR_MAP[letter.toUpperCase()] = { key: letter.toUpperCase(), shift: true };
}
for (let i = 0; i <= 9; i++) {
  CHAR_MAP[String(i)] = { key: String(i), shift: false };
}
CHAR_MAP[' '] = { key: 'Space', shift: false };
CHAR_MAP['\n'] = { key: 'Enter', shift: false };
CHAR_MAP['\t'] = { key: 'Tab', shift: false };

/** Types literal text character-by-character. Throws on unsupported characters. */
export function simulateText(text: string): void {
  for (const ch of text) {
    const mapped = CHAR_MAP[ch];
    if (!mapped) throw new Error(`Character "${ch}" is not supported by text simulation (ASCII/US-layout only).`);
    const code = keycodeFor(mapped.key);
    if (mapped.shift) uIOhook.keyToggle(UiohookKey.Shift, 'down');
    uIOhook.keyToggle(code, 'down');
    uIOhook.keyToggle(code, 'up');
    if (mapped.shift) uIOhook.keyToggle(UiohookKey.Shift, 'up');
  }
}
