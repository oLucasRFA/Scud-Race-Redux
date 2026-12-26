'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('reduxDriverFiles', {
  request: (op,file) => ipcRenderer.invoke('redux-driver-files',op,file),
});
contextBridge.exposeInMainWorld('scudMotion', {
  select: slot => ipcRenderer.send('scud-motion-select', slot),
  onSample: callback => { ipcRenderer.on('scud-motion-data', (_, sample) => callback(sample)); },
});
contextBridge.exposeInMainWorld('scudYaml', {
  save: (name,yaml) => ipcRenderer.invoke('redux-save-yaml',name,yaml),
});
contextBridge.exposeInMainWorld('scudReplays', {
  request: (op,name,data) => ipcRenderer.invoke('redux-replays',op,name,data),
});
contextBridge.exposeInMainWorld('scudLan', {
  request: (op,data) => ipcRenderer.invoke('redux-lan',op,data),
});
contextBridge.exposeInMainWorld('scudDisplays', {
  list: () => ipcRenderer.invoke('redux-displays'),
});
