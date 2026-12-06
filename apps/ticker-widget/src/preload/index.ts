import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import { IPC } from '../shared/ipc';
import type { AppState } from '../shared/types';
import type { TickerApi } from './api';

const api: TickerApi = {
  getState: () => ipcRenderer.invoke(IPC.getState),
  addSymbol: (input) => ipcRenderer.invoke(IPC.addSymbol, input),
  removeSymbol: (symbol) => ipcRenderer.invoke(IPC.removeSymbol, symbol),
  reorder: (symbols) => ipcRenderer.invoke(IPC.reorder, symbols),
  setCompact: (on) => ipcRenderer.invoke(IPC.setCompact, on),
  setOpacity: (value) => ipcRenderer.invoke(IPC.setOpacity, value),
  setLaunchAtLogin: (on) => ipcRenderer.invoke(IPC.setLaunchAtLogin, on),
  checkForUpdates: () => ipcRenderer.invoke(IPC.checkForUpdates),
  openUpdatePage: () => ipcRenderer.send(IPC.openUpdatePage),
  resizeToContent: (height) => ipcRenderer.send(IPC.resizeToContent, height),
  hide: () => ipcRenderer.send(IPC.hide),
  quit: () => ipcRenderer.send(IPC.quit),
  reportRendered: (report) => ipcRenderer.send(IPC.reportRendered, report),
  onUpdate: (callback) => {
    const listener = (_e: IpcRendererEvent, state: AppState) => callback(state);
    ipcRenderer.on(IPC.stateUpdate, listener);
    return () => {
      ipcRenderer.removeListener(IPC.stateUpdate, listener);
    };
  },
};

contextBridge.exposeInMainWorld('ticker', api);
