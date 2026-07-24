const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pomodoroAPI', {
  sendNotification: (title, body) =>
    ipcRenderer.invoke('send-notification', { title, body }),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('set-always-on-top', flag),
  minimizeWindow: () => ipcRenderer.invoke('minimize-window'),
  closeWindow: () => ipcRenderer.invoke('close-window'),
  updateTrayTooltip: (text) => ipcRenderer.invoke('update-tray-tooltip', text),
});
