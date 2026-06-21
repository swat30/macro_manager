import { app, BrowserWindow } from 'electron';
import * as path from 'path';
import { MacroStore } from './macroStore';
import { HotkeyListener } from './hotkeyListener';
import { executeMacro } from './actionExecutor';
import { HoldController } from './holdController';
import { createTray } from './tray';
import { registerIpcHandlers } from './ipc';
import { isLaunchAtLoginEnabled, setLaunchAtLogin } from './autoLaunch';
import { NoticeCenter } from './notices';
import { Notice } from '../shared/ipc';
import { Macro } from '../shared/types';

let editorWindow: BrowserWindow | null = null;
let listeningEnabled = true;
const notices = new NoticeCenter();
const holdController = new HoldController();
notices.on('changed', (updated: Notice[]) => {
  editorWindow?.webContents.send('notices:changed', updated);
});

function openEditorWindow(): void {
  if (editorWindow) {
    editorWindow.focus();
    return;
  }
  editorWindow = new BrowserWindow({
    width: 900,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, '..', 'renderer', 'preload.js'),
      contextIsolation: true,
    },
  });
  editorWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  editorWindow.webContents.on('console-message', (_e, level, message) => {
    console.log(`[renderer:${level}]`, message);
  });
  editorWindow.webContents.on('did-fail-load', (_e, code, desc) => {
    console.error('[renderer] did-fail-load', code, desc);
  });
  editorWindow.on('closed', () => {
    editorWindow = null;
  });
}

async function main(): Promise<void> {
  app.setName('macro-manager'); // otherwise unpackaged dev runs default to userData under "Electron"
  await app.whenReady();

  const store = new MacroStore(app.getPath('userData'));
  const listener = new HotkeyListener();

  listener.on('trigger', (macroId: string) => {
    if (!listeningEnabled) return;
    const macro = store.macros.find((m) => m.id === macroId);
    if (!macro || !macro.enabled) return;
    if (macro.kind === 'holdToggle') void holdController.start(macro);
    else void executeMacro(macro);
  });

  listener.on('warning', (message: string) => {
    console.warn('[hotkey]', message);
    notices.push('warning', message);
  });

  holdController.on('warning', (message: string) => {
    console.warn('[hold]', message);
    notices.push('warning', message);
  });

  store.on('loaded', (macros) => {
    listener.setMacros(macros);
    // listener.setMacros() calls globalShortcut.unregisterAll(), which would
    // silently drop an in-progress hold's Escape guard along with everything
    // else — reapply it so Escape keeps working if a hold is still active.
    holdController.reapplyEscapeGuard();
    // Safety net: a macro that got disabled or deleted out from under an
    // active hold (via the editor) must have that hold force-released —
    // otherwise its key/mouse-button stays stuck down with no way to release it.
    for (const held of holdController.activeMacros) {
      const current = (macros as Macro[]).find((m) => m.id === held.id);
      if (!current || !current.enabled) void holdController.releaseMacro(held.id);
    }
    editorWindow?.webContents.send('macros:changed', macros);
  });
  store.on('error', (err: Error) => {
    console.error('[macroStore]', err.message);
    notices.push('error', err.message);
  });

  await store.init();
  registerIpcHandlers(store, notices);

  const launchAtLogin = await isLaunchAtLoginEnabled();

  createTray(
    {
      onToggleListening: (enabled) => {
        listeningEnabled = enabled;
        if (!enabled) void holdController.releaseAll();
      },
      onToggleLaunchAtLogin: (enabled) => {
        void setLaunchAtLogin(enabled);
      },
      onOpenEditor: openEditorWindow,
      onQuit: () => {
        void (async () => {
          await holdController.releaseAll();
          holdController.dispose();
          listener.dispose();
          store.dispose();
          app.quit();
        })();
      },
    },
    { launchAtLogin },
    holdController
  );

  // macOS: keep running in the background without a dock window even if all
  // editor windows are closed — this is a tray-resident app, not a per-window one.
  app.on('window-all-closed', () => {
    // No-op: stay resident in the tray rather than quitting when the editor window closes.
  });

  if (process.env.MACRO_DEBUG_AUTO_OPEN) openEditorWindow();
}

void main();
