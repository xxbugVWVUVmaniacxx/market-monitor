import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import { IPC } from '../shared/ipc';
import type { AppState } from '../shared/types';
import type { TickerApi } from './api';

const api: TickerApi = {
  getState: () => ipcRenderer.invoke(IPC.getState),
  createSection: () => ipcRenderer.invoke(IPC.createSection),
  renameSection: (id, name) => ipcRenderer.invoke(IPC.renameSection, id, name),
  deleteSection: (id) => ipcRenderer.invoke(IPC.deleteSection, id),
  setSectionRange: (id, range) => ipcRenderer.invoke(IPC.setSectionRange, id, range),
  setSectionCollapsed: (id, collapsed) => ipcRenderer.invoke(IPC.setSectionCollapsed, id, collapsed),
  reorderSections: (ids) => ipcRenderer.invoke(IPC.reorderSections, ids),
  addSymbol: (sectionId, input) => ipcRenderer.invoke(IPC.addSymbol, sectionId, input),
  removeSymbol: (sectionId, symbol) => ipcRenderer.invoke(IPC.removeSymbol, sectionId, symbol),
  moveSymbol: (from, to, symbol, toIndex) => ipcRenderer.invoke(IPC.moveSymbol, from, to, symbol, toIndex),
  reorderSymbols: (sectionId, symbols) => ipcRenderer.invoke(IPC.reorderSymbols, sectionId, symbols),
  setCompact: (on) => ipcRenderer.invoke(IPC.setCompact, on),
  setOpacity: (value) => ipcRenderer.invoke(IPC.setOpacity, value),
  setLaunchAtLogin: (on) => ipcRenderer.invoke(IPC.setLaunchAtLogin, on),
  setBackgroundUpdates: (on) => ipcRenderer.invoke(IPC.setBackgroundUpdates, on),
  checkForUpdates: () => ipcRenderer.invoke(IPC.checkForUpdates),
  openUpdatePage: () => ipcRenderer.send(IPC.openUpdatePage),
  resizeToContent: (height) => ipcRenderer.send(IPC.resizeToContent, height),
  reportVisibility: (visible) => ipcRenderer.send(IPC.reportVisibility, visible),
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
