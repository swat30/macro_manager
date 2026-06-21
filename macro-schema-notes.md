# Macro config schema — design notes

Companion to [macro-config.schema.json](macro-config.schema.json) and [macros.example.json](macros.example.json). Explains the *why* behind shape decisions that aren't obvious from the schema alone.

## Top-level: `version`

Single integer, `const: 1` for now. Bump only on a breaking shape change. The app should refuse to load (not silently coerce) a config whose `version` it doesn't recognize — better to surface "unsupported config version" than guess.

## `trigger`: chord now, sequence later without a rewrite

`trigger` is an object with a `type` discriminator. Today only `"chord"` exists. The PRD (§6.1) explicitly wants Vim-style key-sequences addable later without reshaping existing macros — so `type` is the extension point:

```json
{ "type": "chord", "keys": ["Ctrl", "Shift", "M"] }
```

A future sequence trigger would be a *sibling* variant, e.g. `{ "type": "sequence", "steps": [...], "timeoutMs": 1000 }`, added as another branch of the `oneOf` — existing `"chord"` macros need zero migration.

`keys` is an unordered array of canonical key names. Order in the array is irrelevant (it's a chord, not a sequence) — `["Ctrl","Shift","M"]` and `["Shift","Ctrl","M"]` are the same trigger. Match logic should normalize (e.g. sort) before comparing.

**Key naming**: use `Ctrl`, `Alt`, `Shift`, `Meta` for modifiers (`Meta` = Cmd on macOS, Win key on Windows, Super on Linux — one canonical name, mapped to the OS-native key at the hook layer, not stored per-OS). Everything else is the literal key name (`A`-`Z`, `0`-`9`, `F1`-`F24`, `Space`, `Enter`, `Tab`, `Escape`, `Up`/`Down`/`Left`/`Right`, etc.). This keeps the config file portable across OSes when you hand-edit and copy it between machines.

## `scope`: global vs. app, and what "app" means cross-platform

Same `type` discriminator pattern. `"global"` has no extra fields. `"app"` carries a `match` object captured at the moment you pick the process in the editor:

- `processName` is the **primary match key** — required, e.g. `"Code.exe"` on Windows, `"Code"` on macOS/Linux. This is what the focused-window detector compares against at trigger time.
- `path` and `bundleId` are stored for **display and disambiguation only** (so the editor can show "VS Code — C:\...\Code.exe" instead of a bare process name) — they are not required to match at runtime. Don't make the match logic depend on `path`; executables move (updates, reinstalls), process names are more stable.

This intentionally does not try to be a robust app-identity system (no code-signing checks, no version pinning). It's a local single-user tool — `processName` matching is good enough and matches what `active-win`-style libraries hand you.

## `actions`: discriminated union per type, no `continueOnError` field

Three action types (`keystroke`, `launchApp`, `shellCommand`), each a separate branch of the `action` `oneOf`, each with its own required fields validated independently — no shared base object with optional type-specific fields, so a malformed action fails schema validation clearly instead of silently passing with the wrong fields ignored.

`delayAfterMs` exists on every action type (optional pause before the next step runs) — useful for things like the VS Code example where a format command needs a moment before save fires.

**Deliberately absent**: a per-action `continueOnError` / `haltOnError` field. This was an open question in the PRD; resolved as halt-and-log, fixed for all macros, no per-macro or per-action override in v1. If that decision changes later, this is a non-breaking *additive* schema change (new optional field, old macros keep working under the implicit "halt" default).

`keystroke.mode` is `"text"` (literal typed string, supports `\n` for Enter) or `"combo"` (a `keys` chord, reusing the same key-name vocabulary as triggers). Required field differs by mode (`text` vs `keys`) — not enforced by JSON Schema's `oneOf` here for simplicity (both fields are just optional on the object); the editor UI and executor should validate the mode/field pairing at runtime rather than relying on schema strictness for this one case.

## `kind`: hold-toggle as a separate macro shape, not a chainable action

A macro is `{ ...base fields, actions: [...] }` (action chain, `kind` omitted or `"actionChain"`) or `{ ...base fields, kind: "holdToggle", hold: HoldTarget }`. `kind` is optional on the action-chain branch specifically so every pre-existing config file with no `kind` field at all stays valid with zero migration.

Hold-toggle is a **separate macro kind**, not a fourth action type you can chain alongside keystroke/launchApp/shellCommand. Chaining would raise an unanswerable question: if a macro types some text *and* holds a key, does the second trigger press (which releases the hold) also re-run the typing step? Keeping hold-toggle as its own macro shape — trigger toggles exactly one held key or mouse button, nothing else — avoids that ambiguity entirely.

`HoldTarget` is `{ type: "key", keys: [...] }` (reuses the same chord key-name vocabulary as triggers — held together, not pressed in sequence) or `{ type: "mouseButton", button: "left" | "middle" | "right" }`. No mouse movement/dragging — that's a different feature (recording/replay), still out of scope per the PRD's non-goals.

**Mouse-button simulation needed a second native dependency.** `uiohook-napi` (already in the stack for keystroke simulation) only simulates keyboard input — confirmed by reading its actual type definitions, not assumed. `@nut-tree-fork/nut-js` (the maintained fork; the original `@nut-tree/nut-js` package is gone from npm) was added solely for `mouse.pressButton`/`releaseButton`. Verified it loads correctly under Electron's bundled Node before committing to it, since native modules are a real risk in Electron specifically.

**Synthetic key-down does not auto-repeat — had to build that manually.** Confirmed via uiohook's own low-level hook: holding a single synthetic key-down injected for 2 seconds produces exactly one keydown event, never more. Windows' real auto-repeat is generated by the keyboard driver for *physical* keys only; it does not kick in for synthetic `SendInput`-style injection. So a "held" key wouldn't actually repeat into a text field, even though `GetAsyncKeyState`-style polling (how most games read held keys) would still correctly see it as down the whole time. To make hold-toggle behave like an actually-held key for both kinds of consumers, the key-down is re-injected on a fixed 40ms interval for as long as the hold is active (see `holdController.ts`) — not read from the user's real OS repeat-rate setting, just a reasonable fixed approximation.

**Release model: Escape, not re-pressing the trigger.** Originally the same trigger chord toggled a hold on and off. Changed: the trigger only *starts* a hold now — pressing it again while already held is a no-op. **Escape** is the release mechanism, and it releases *every* active hold at once, not just the most recently started one (a single panic button is simpler to reason about than tracking which trigger maps to which hold). Escape is only grabbed via `globalShortcut` (same mechanism as trigger chords, so it's swallowed system-wide) while at least one hold is active, and released back to normal the instant nothing is held — so Escape behaves completely normally everywhere else, the rest of the time. One real gotcha this caused: `HotkeyListener.setMacros()` calls `globalShortcut.unregisterAll()` on *every* macro store reload (save/delete/hot-reload), which would silently wipe the independently-registered Escape guard too. `HoldController.reapplyEscapeGuard()` is called right after every `setMacros()` to re-grab Escape if a hold is still active — otherwise an in-progress hold would quietly lose its only release mechanism the next time you touched any macro in the editor.

**Focus-loss auto-release.** A hold scoped to a specific app polls (every 250ms, only while at least one scoped hold is actually active — not constantly) whether that app is still focused; losing focus releases the hold immediately, so e.g. a held "W" doesn't leak into whatever you alt-tab to next. Re-pressing the trigger starts a fresh hold rather than resuming.

**Force-release safety net.** Quitting the app, disabling the tray's "Listening" toggle, or disabling/deleting the specific macro all force-release any hold it's responsible for — same `HoldController.release()` path as a normal toggle-off, so there's exactly one place that can ever put a key/button back up, and a crash mid-hold can't disagree with itself about what's still down.

## Duplicate-chord rule (in-app, not an OS-level conflict)

Decided: warn on save when a new/edited macro's chord collides with an existing **enabled** macro, and let the user choose to delete the old binding or cancel the edit. Precise collision rule, since scope matters:

- Two macros with the **same chord** and **`scope.type: "global"`** on either side → always a collision (global fires regardless of focus, so it'll always race the other).
- Two macros with the **same chord** and **the same `scope.match.processName`** → collision (both would fire when that app is focused).
- Two macros with the **same chord** but **different, non-global app scopes** → not a collision (e.g. `Ctrl+Alt+F` scoped to VS Code and `Ctrl+Alt+F` scoped to a terminal can coexist — they can never both be "the focused app" at once).
- Disabled macros are excluded from collision checks entirely — only `enabled: true` macros can collide.

This rule lives in app logic (the editor's save-time validator), not in the JSON Schema — schema validation only confirms the file is well-formed, not that the macro set is internally consistent.

## Storage format note

PRD says "JSON or YAML." Schema above is written as JSON Schema but applies equally to a YAML file (YAML is a superset for this purpose) — if YAML is the on-disk format, validate by parsing to the same in-memory shape and running it through this schema. Not deciding JSON-vs-YAML here since it's a pure serialization choice that doesn't affect this shape; flag it as a remaining pick before the storage layer is built.
