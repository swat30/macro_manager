// Mirrors macro-config.schema.json. Keep these in sync by hand — schema is the
// source of truth for on-disk validation, these are the in-memory shapes.

export type KeyName = string; // canonical names: Ctrl, Alt, Shift, Meta, A-Z, 0-9, F1-F24, Space, Enter, ...

export interface ChordTrigger {
  type: 'chord';
  keys: KeyName[];
}

export type Trigger = ChordTrigger;

export interface GlobalScope {
  type: 'global';
}

export interface AppScopeMatch {
  processName: string;
  path?: string;
  bundleId?: string;
}

export interface AppScope {
  type: 'app';
  match: AppScopeMatch;
}

export type Scope = GlobalScope | AppScope;

export interface KeystrokeAction {
  type: 'keystroke';
  mode: 'text' | 'combo';
  text?: string;
  keys?: KeyName[];
  delayAfterMs?: number;
}

export interface LaunchAppAction {
  type: 'launchApp';
  path: string;
  args?: string[];
  cwd?: string;
  delayAfterMs?: number;
}

export interface ShellCommandAction {
  type: 'shellCommand';
  command: string;
  shell?: string;
  cwd?: string;
  env?: Record<string, string>;
  delayAfterMs?: number;
}

export type Action = KeystrokeAction | LaunchAppAction | ShellCommandAction;

export interface HoldKeyTarget {
  type: 'key';
  keys: KeyName[];
}

export interface HoldMouseTarget {
  type: 'mouseButton';
  button: 'left' | 'middle' | 'right';
}

export type HoldTarget = HoldKeyTarget | HoldMouseTarget;

interface MacroBase {
  id: string;
  name: string;
  enabled: boolean;
  trigger: Trigger;
  scope: Scope;
}

/** 'kind' optional + defaults to this shape — keeps pre-hold-toggle config files valid with no migration. */
export interface ActionChainMacro extends MacroBase {
  kind?: 'actionChain';
  actions: Action[];
}

/** Press toggles between holding 'hold' down and releasing it. No chained actions — see macro-schema-notes.md. */
export interface HoldToggleMacro extends MacroBase {
  kind: 'holdToggle';
  hold: HoldTarget;
}

export type Macro = ActionChainMacro | HoldToggleMacro;

export interface MacroConfig {
  version: 1;
  macros: Macro[];
}
