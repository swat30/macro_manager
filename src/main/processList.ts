import { exec } from 'child_process';
import { ProcessInfo } from '../shared/ipc';

/**
 * Lists distinct running processes for the app-scope picker. Uses
 * platform-native commands instead of an npm dep — avoids the ESM/CJS
 * interop pain that bit us before.
 */
export async function listProcesses(): Promise<ProcessInfo[]> {
  try {
    const names = process.platform === 'win32' ? await listWindows() : await listUnix();
    const seen = new Set<string>();
    return names
      .filter((n) => {
        const key = n.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((processName) => ({ processName }))
      .sort((a, b) => a.processName.localeCompare(b.processName));
  } catch (err) {
    console.error('[processList] failed:', (err as Error).message);
    return [];
  }
}

function run(command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    exec(command, { maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout);
    });
  });
}

async function listWindows(): Promise<string[]> {
  // /FO CSV: comma-separated; /NH: no header row. First column is image name.
  const stdout = await run('tasklist /FO CSV /NH');
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      // "image.exe","1234","Session..."  → take the first quoted field
      const match = line.match(/^"([^"]+)"/);
      return match ? match[1] : '';
    })
    .filter(Boolean);
}

async function listUnix(): Promise<string[]> {
  // -A: all processes; -o comm=: only the command name, no header.
  const stdout = await run('ps -A -o comm=');
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}
