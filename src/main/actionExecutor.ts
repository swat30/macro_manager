import { spawn, exec } from 'child_process';
import { ActionChainMacro, Action } from '../shared/types';
import { simulateCombo, simulateText } from './keysim';
import { matchesScope } from './scopeMatch';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runAction(action: Action): Promise<void> {
  switch (action.type) {
    case 'keystroke':
      if (action.mode === 'text') {
        if (!action.text) throw new Error('keystroke action mode="text" requires "text".');
        simulateText(action.text);
      } else {
        if (!action.keys?.length) throw new Error('keystroke action mode="combo" requires "keys".');
        simulateCombo(action.keys);
      }
      break;

    case 'launchApp':
      await new Promise<void>((resolve, reject) => {
        const child = spawn(action.path, action.args ?? [], {
          cwd: action.cwd,
          detached: true,
          stdio: 'ignore',
        });
        child.once('error', reject);
        // Don't wait for the launched app to exit — fire-and-forget, but do
        // confirm the spawn itself didn't immediately fail.
        setImmediate(resolve);
        child.unref();
      });
      break;

    case 'shellCommand':
      await new Promise<void>((resolve, reject) => {
        exec(
          action.command,
          { cwd: action.cwd, env: { ...process.env, ...action.env }, shell: action.shell },
          (err) => (err ? reject(err) : resolve())
        );
      });
      break;
  }

  if (action.delayAfterMs) await sleep(action.delayAfterMs);
}

export interface ExecutionResult {
  macroId: string;
  ranSteps: number;
  haltedAt?: { stepIndex: number; error: string };
}

/**
 * Runs a macro's action chain in order. Halt-and-log on first failure — this
 * is fixed v1 behavior (PRD §9.1), not configurable per-macro or per-action.
 */
export async function executeMacro(macro: ActionChainMacro): Promise<ExecutionResult> {
  if (!(await matchesScope(macro.scope))) {
    return { macroId: macro.id, ranSteps: 0 };
  }

  for (let i = 0; i < macro.actions.length; i++) {
    try {
      await runAction(macro.actions[i]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Macro "${macro.name}" halted at step ${i} (${macro.actions[i].type}): ${message}`);
      return { macroId: macro.id, ranSteps: i, haltedAt: { stepIndex: i, error: message } };
    }
  }

  return { macroId: macro.id, ranSteps: macro.actions.length };
}
