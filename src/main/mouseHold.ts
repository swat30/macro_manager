import { mouse, Button } from '@nut-tree-fork/nut-js';

/**
 * uiohook-napi (used elsewhere for keystroke simulation) can only simulate
 * keyboard input, not mouse buttons — see macro-schema-notes.md for why this
 * separate dependency exists just for the mouse-button half of hold-toggle.
 */
const BUTTON_MAP: Record<'left' | 'middle' | 'right', Button> = {
  left: Button.LEFT,
  middle: Button.MIDDLE,
  right: Button.RIGHT,
};

export async function pressMouseButtonDown(button: 'left' | 'middle' | 'right'): Promise<void> {
  await mouse.pressButton(BUTTON_MAP[button]);
}

export async function releaseMouseButtonHeld(button: 'left' | 'middle' | 'right'): Promise<void> {
  await mouse.releaseButton(BUTTON_MAP[button]);
}
