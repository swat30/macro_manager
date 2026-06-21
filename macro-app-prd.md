# PRD: Keyboard Macro Manager

**Status:** Draft v1
**Owner:** [you]
**Last updated:** 2026-06-20

## 1. Summary

A cross-platform desktop app (Windows, macOS, Linux) that lets a user define keyboard chord triggers (e.g. `Ctrl+Shift+M`) mapped to macros. A macro is one or more chained actions — simulated keystrokes/text, launching an app, or running a shell command/script. Macros can optionally be scoped to only fire when a specific application is focused. The app runs as a single local binary that is both the configuration UI and the background keyboard listener — no server, no sync, no account.

## 2. Goals

- Define a macro: trigger (key chord) → one or more chained actions.
- Action types: simulate keystrokes/text, launch an application, run a shell command/script — chainable in sequence.
- Optionally scope a macro to a specific app, selected from currently running processes, where the macro **only fires if that app is the focused/active window**.
- Run on Windows, macOS, and Linux from day one.
- Macros stored locally as a human-readable JSON/YAML file — editable by hand if desired.
- Simple inline list/table editor for managing macros — no visual node-graph builder for v1.
- Configurable: run at startup / live in system tray, or be launched manually.

## 3. Non-goals (v1)

- No multi-device sync or central management server.
- No macro marketplace/sharing.
- No visual drag-and-drop step builder (table editor only).
- No mobile companion app.
- No record-and-replay of mouse movement (keyboard-triggered only; revisit mouse actions as a future action type, not v1).

## 4. Users

Primary user: you, across your own Windows/macOS/Linux desktops. Single-user, local-only, no auth system needed beyond OS-level permissions.

## 5. Architecture

**Pattern:** Single self-contained app per machine. The same process owns both the UI (for editing macros) and the background service (for listening to global key events and executing actions). No client/server split, no agent.

**Stack recommendation:** Electron.
- Rationale: mature, cross-platform, actively maintained global-hotkey/keyboard-hook libraries exist for Node (`uiohook-napi`), tray + autostart are well-trodden (`auto-launch`, Electron's built-in `Tray` API), and UI + "backend" logic share one language (JS/TS), minimizing glue code and time-to-first-working-build.
- Tradeoff acknowledged: heavier footprint and memory use than a Rust-based alternative (e.g. Tauri). Worth revisiting post-v1 if resource usage becomes a real problem — not worth the delay now.

**Key components:**
| Component | Responsibility |
|---|---|
| Hotkey listener | Chord registration/detection via Electron's `globalShortcut` (native conflict detection, swallows the keystroke on fire). Will need replacing — not extending — with a raw-hook-based listener if Vim-style sequences are built post-v1, since `globalShortcut` only does discrete chord registration, not continuous key-stream monitoring. |
| Focused-window detector | Identify active app for app-scoped macros (OS-specific: `active-win` or equivalent) |
| Action executor | Runs the action chain for a triggered macro (keystroke simulation via `uiohook-napi`, process launch, shell exec) |
| Hold controller | For hold-toggle macros: presses/releases a key (via `uiohook-napi`, with manual repeat-injection since synthetic input doesn't auto-repeat) or mouse button (via `@nut-tree-fork/nut-js`, since `uiohook-napi` can't simulate mouse input at all), polls for focus-loss on scoped holds, force-releases on quit/disable/delete |
| Macro store | Reads/writes the local JSON/YAML config file |
| Tray controller | Manages startup behavior, tray icon (`assets/tray-icon.png`, generated placeholder — swap for real branding before shipping), enable/disable toggle |
| Editor UI | Electron renderer window — table-based macro list/editor |

## 6. Functional requirements

### 6.1 Macro definition
- A macro has: name, trigger (key chord), optional app scope, ordered list of actions, enabled/disabled flag.
- Trigger: key **chord** (simultaneous keypress, e.g. `Ctrl+Shift+M`). Key-sequence (Vim-style, one-after-another) is explicitly out of scope for v1 but the trigger schema should be designed so it isn't a rewrite to add later.

### 6.2 Action types (chainable, run in order)
1. **Simulate keystrokes/text** — send literal text or a key combination as if typed.
2. **Launch app** — start a specified executable/application.
3. **Run shell command/script** — execute an arbitrary command or script file.
- Actions in a single macro can mix types and run sequentially.
- Need to define: does a failed step (e.g. command exits non-zero) halt the chain or continue? → **open question, default to halt-and-log.**

### 6.2a Hold-toggle macros (post-v1 addition)
- A macro can be a **hold-toggle** instead of an action chain: pressing the trigger starts holding a single keyboard key/combo or mouse button (left/middle/right) down. Mutually exclusive with the action chain — see [macro-schema-notes.md](macro-schema-notes.md) for why this is a separate macro `kind` rather than a fourth chainable action type.
- **Escape releases it**, not the trigger chord — pressing the trigger again while already held does nothing. Escape releases *every* active hold at once (not just the most recent one) and is only grabbed system-wide while at least one hold is active, reverting to normal Escape behavior everywhere the instant nothing's held.
- No mouse movement/dragging — button state only. Movement/drag recording remains out of scope (§3).
- A scoped (app-specific) hold auto-releases if you switch away from that app while it's active, rather than continuing to hold into whatever you tab to next.
- Quitting the app, disabling the tray's "Listening" toggle, or disabling/deleting the specific macro all force-release any hold it's responsible for — no held key/button survives past the thing that caused it.
- Tray icon changes color while any hold is active (amber vs. idle indigo), with the tooltip naming which macro(s) are currently held.

### 6.3 App scoping
- When editing a macro, user can pick a target app from a list of currently running processes — listed via platform-native commands (`tasklist` on Windows, `ps` on macOS/Linux) rather than an npm dependency, after an ESM/CommonJS interop bug in an earlier library choice (`ps-list`) silently broke the picker.
- If a scope is set, the macro **only fires** when that app is the focused/active window. No scope = global, fires regardless of focused app.

### 6.4 Config schema

Macro shape (trigger/scope/actions) is formalized in [macro-config.schema.json](macro-config.schema.json), with design rationale in [macro-schema-notes.md](macro-schema-notes.md) and a sample file in [macros.example.json](macros.example.json). Notable points carried from §9's resolved questions:
- `trigger.type` is a discriminator (`"chord"` only for now) so key-sequences can be added later as a sibling variant, not a rewrite.
- `scope.match.processName` is the cross-platform app-scope match key; `path`/`bundleId` are display-only.
- No per-action `continueOnError` field — halt-and-log is fixed, not configurable (§9.1).
- Duplicate-chord collision rule (same chord + overlapping scope) is enforced at save time in app logic, not in the schema itself (§9.3).
- `kind` discriminator (optional, `"actionChain"` default vs. required `"holdToggle"`) keeps every pre-hold-toggle config file valid with zero migration — see §6.2a and macro-schema-notes.md.

### 6.5 Storage
- Macros persisted to a local JSON or YAML file (human-editable, version-controllable if the user wants to `git` it themselves).
- File location: OS-conventional app-config directory.
- App watches the file for hand-edits and hot-reloads (resolved, see §9.2).

### 6.6 UI
- Macro list lives in a table (name / trigger / scope / actions summary / enabled toggle); the enabled toggle is the only literally inline-editable cell. Add/edit opens a separate panel below the table rather than true cell-level inline editing — closer to a row-expand than originally scoped, but still no modal flow.
- Empty state ("No macros yet — click + New macro to add one") instead of a blank table when there are no macros.
- On save, validate the new/edited macro's chord against existing **enabled** macros per the duplicate-chord rule (§6.4); if it collides, prompt to either delete the conflicting macro's binding or cancel the edit.
- A dismissible notices banner above the table surfaces operational warnings/errors that used to be console-only: macro-file parse/validation failures (e.g. a bad hand-edit) and hotkey registration failures (e.g. two macros sharing a chord, or another app already owning it). In-memory only, capped at 20, not persisted — these are transient signals, not part of the macro config.

### 6.7 Runtime behavior
- Startup/tray behavior is **user-configurable**: launch at login + run in tray, or manual launch only — toggled via a checkbox in the tray menu (`auto-launch` package wraps the OS-level registration directly — Windows registry Run key, macOS LaunchAgent, Linux .desktop autostart — so there's no separate settings file to keep in sync). Default is manual launch only; the user opts in. Verified on Windows: toggling adds/removes a real `HKCU\...\Run` entry.
- Tray icon shows running/listening state and provides a quick enable/disable toggle for the whole listener (independent of the launch-at-login toggle).
- Known dev-only caveat: unpackaged `npm start` runs register the raw Electron binary's identity, not the app's — resolves naturally once packaged via electron-builder (`process.execPath` then points at the real app binary).

## 7. Platform-specific risks (flag early, don't let these surprise us mid-build)

| Platform | Risk |
|---|---|
| macOS | Global key listening requires **Accessibility** (and possibly **Input Monitoring**) permission grants — user must manually approve in System Settings; first-run flow needs to explain this clearly. |
| Windows | Some apps run elevated (admin); a non-elevated listener can't inject keys into them. May need to surface this limitation rather than silently fail. |
| Linux | Behavior differs significantly between **X11** (global hooks are straightforward) and **Wayland** (compositor-level restrictions on global key capture vary by distro/compositor — this is the highest-risk platform and may limit functionality or require per-compositor workarounds). |

These should be called out to the user in-app (e.g. permission setup wizard, Wayland caveat banner) rather than discovered as silent failures.

## 8. Success criteria

- App installs and runs on all three OSes without manual dependency installation.
- User can define a macro (chord → chained actions, optionally app-scoped) entirely through the table UI in under a minute.
- Macro fires reliably within the focused app when scoped, and globally when not.
- Config file remains hand-editable and changes are picked up by the app.

## 9. Open questions — resolved

1. **Halt vs. continue on failed step:** Halt-and-log, fixed behavior. No per-macro override in v1.
2. **Hot-reload vs. restart-only:** Hot-reload on external file change.
3. **In-app duplicate chord (two macros bound to the same chord):** Warn on save when a chord collides with an existing macro's trigger. Offer the user a choice: delete the old binding (replace) or cancel the new one (keep editing). Never silently allow two enabled macros to hold the same chord.
4. **OS-level hotkey conflicts (another app/OS already owns the chord):** Detect hotkey registration failure at the OS level and surface a warning in the UI rather than failing silently/never firing.
5. **Wayland support:** Best-effort — attempt capture where the compositor/portal allows it, show a known-limitations banner when it can't. Not unsupported, not guaranteed.
6. **Shell-command action safety:** No runtime sandboxing or per-fire confirmation (single-user, power-user tool). Editor UI confirms once when a shell-command action is *added* to a macro, to catch mistakes rather than restrict intent.
7. **macOS distribution:** Personal-use builds, unsigned. Accept Gatekeeper warnings and the need to re-grant Accessibility/Input Monitoring permission after rebuilds. Revisit signing/notarization only if distributing beyond your own machines.
8. **Updates across machines:** GitHub Releases + `electron-updater`, despite the single-user/no-server framing — worth the setup for a working update flow across three OSes.

9. **Chord listener implementation & keystroke swallow:** Use Electron's `globalShortcut` for chord registration in v1 (native registration-failure detection satisfies §9.4 above; natively swallows the chord so the focused app doesn't also receive it as input). Known tradeoff: this is a different listener implementation than a raw key-stream hook, so adding Vim-style sequences later means *replacing* the listener, not extending it — the macro config schema (`trigger.type`) is unaffected either way. `uiohook-napi` remains in the stack for the action executor's keystroke-simulation action, unrelated to listening.

## 9a. Build sequence decision

Per §10, validate the hotkey listener + action executor on **Windows first** (primary daily driver), including confirming the non-elevated-process limitation (§7) early, before wiring up macOS/Linux.

## 10. Suggested build sequence

You asked to go broad on features rather than a single-OS slice — noting this anyway since it affects engineering order, not scope: build and validate the hotkey listener + action executor on **one OS first** (recommend whichever is your primary daily driver) before wiring up the other two, since the hook/permission layer is the highest-risk, most OS-specific part of this app. UI, storage, and action-chaining logic are OS-agnostic and only need to be built once.
