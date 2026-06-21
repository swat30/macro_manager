// Pure type-only contract between main and renderer over the preload bridge.
// Deliberately has zero runtime imports (no 'electron', nothing from src/main)
// so the renderer's standalone ES-module compile never reaches into the main
// process's CommonJS module graph (which would otherwise re-emit preload.js
// as ESM and overwrite the correct CommonJS build of it).

import { Macro } from './types';

export type SaveResult =
  | { status: 'ok' }
  | { status: 'conflict'; conflictingMacroId: string; conflictingMacroName: string };

export interface ProcessInfo {
  processName: string;
  path?: string;
}

export interface Notice {
  id: string;
  level: 'error' | 'warning';
  message: string;
  timestamp: number;
}

export interface MacroApi {
  getMacros(): Promise<Macro[]>;
  saveMacro(macro: Macro, options?: { replaceConflict?: boolean }): Promise<SaveResult>;
  deleteMacro(macroId: string): Promise<void>;
  listProcesses(): Promise<ProcessInfo[]>;
  onMacrosChanged(cb: (macros: Macro[]) => void): void;
  getNotices(): Promise<Notice[]>;
  dismissNotice(id: string): Promise<void>;
  onNoticesChanged(cb: (notices: Notice[]) => void): void;
}
