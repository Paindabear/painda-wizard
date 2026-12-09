const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('demo', {
  version: ipcRenderer.sendSync('demo:get-version'),
});
