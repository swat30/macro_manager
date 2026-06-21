import { contextBridge, ipcRenderer } from 'electron';
import { Macro } from '../shared/types';
import { MacroApi, Notice } from '../shared/ipc';

const api: MacroApi = {
  getMacros: () => ipcRenderer.invoke('macros:get'),
  saveMacro: (macro, options) => ipcRenderer.invoke('macros:save', macro, options),
  deleteMacro: (macroId) => ipcRenderer.invoke('macros:delete', macroId),
  listProcesses: () => ipcRenderer.invoke('processes:list'),
  onMacrosChanged: (cb) => {
    ipcRenderer.on('macros:changed', (_event, macros: Macro[]) => cb(macros));
  },
  getNotices: () => ipcRenderer.invoke('notices:get'),
  dismissNotice: (id) => ipcRenderer.invoke('notices:dismiss', id),
  onNoticesChanged: (cb) => {
    ipcRenderer.on('notices:changed', (_event, notices: Notice[]) => cb(notices));
  },
};

contextBridge.exposeInMainWorld('api', api);
