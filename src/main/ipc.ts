import { ipcMain } from 'electron';
import { v4 as uuid } from 'uuid';
import { MacroStore } from './macroStore';
import { NoticeCenter } from './notices';
import { findChordConflict } from './duplicateCheck';
import { listProcesses } from './processList';
import { Macro } from '../shared/types';
import { SaveResult } from '../shared/ipc';

export function registerIpcHandlers(store: MacroStore, notices: NoticeCenter): void {
  ipcMain.handle('notices:get', () => notices.all);
  ipcMain.handle('notices:dismiss', (_event, id: string) => notices.dismiss(id));

  ipcMain.handle('macros:get', () => store.macros);

  ipcMain.handle('processes:list', async () => listProcesses());

  ipcMain.handle('macros:save', (_event, macro: Macro, options?: { replaceConflict?: boolean }): SaveResult => {
    const isNew = !macro.id;
    const toSave: Macro = isNew ? { ...macro, id: uuid() } : macro;

    const conflict = findChordConflict(toSave, store.macros);
    if (conflict && !options?.replaceConflict) {
      return { status: 'conflict', conflictingMacroId: conflict.id, conflictingMacroName: conflict.name };
    }

    let macros = store.macros.filter((m) => m.id !== toSave.id);
    if (conflict && options?.replaceConflict) {
      macros = macros.filter((m) => m.id !== conflict.id);
    }
    macros.push(toSave);
    store.save(macros);
    return { status: 'ok' };
  });

  ipcMain.handle('macros:delete', (_event, macroId: string) => {
    store.save(store.macros.filter((m) => m.id !== macroId));
  });
}
