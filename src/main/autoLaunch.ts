import AutoLaunch from 'auto-launch';

/**
 * Wraps the OS-level "launch at login" registration (Windows registry Run
 * key / macOS LaunchAgent / Linux .desktop autostart entry). This is the
 * source of truth for the tray toggle — no separate settings file to keep
 * in sync, since the OS registration itself is what we're toggling.
 *
 * Known caveat (dev only): in an unpackaged `npm start` run, this registers
 * the raw Electron binary path, which isn't meaningful until the app is
 * actually packaged via electron-builder. Not worth special-casing for dev —
 * packaging resolves it naturally since process.execPath then points at the
 * real app binary.
 */
const autoLauncher = new AutoLaunch({ name: 'macro-manager' });

export async function isLaunchAtLoginEnabled(): Promise<boolean> {
  try {
    return await autoLauncher.isEnabled();
  } catch (err) {
    console.error('[autoLaunch] failed to read login-launch state:', (err as Error).message);
    return false;
  }
}

export async function setLaunchAtLogin(enabled: boolean): Promise<void> {
  try {
    if (enabled) await autoLauncher.enable();
    else await autoLauncher.disable();
  } catch (err) {
    console.error('[autoLaunch] failed to set login-launch state:', (err as Error).message);
  }
}
