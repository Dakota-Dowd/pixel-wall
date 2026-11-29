const { contextBridge, ipcRenderer } = require('electron');

// Exposes a safe bridge from Node.js/Electron to React (`window.desktopAPI`).
contextBridge.exposeInMainWorld('desktopAPI', {
  isElectron: true,
  platform: process.platform,
  setTitle: (title) => ipcRenderer.invoke('app:set-title', title),

  // Single-file operations
  openProject: () => ipcRenderer.invoke('project:open'),
  saveProject: (payload) => ipcRenderer.invoke('project:save', payload),
  exportPng: (payload) => ipcRenderer.invoke('project:export-png', payload),

  // Folder-based Art Bible workspace operations
  openProjectFolder: () => ipcRenderer.invoke('folder:open-dialog'),
  createDemoProject: () => ipcRenderer.invoke('folder:create-demo'),
  scanProjectFolder: (rootPath) => ipcRenderer.invoke('folder:scan', rootPath),
  saveFolderBible: (payload) => ipcRenderer.invoke('folder:save-bible', payload),
  createSubfolder: (payload) => ipcRenderer.invoke('folder:create-subfolder', payload),
  createSpriteInFolder: (payload) => ipcRenderer.invoke('sprite:create-in-folder', payload),
  readSpriteFile: (filePath, projectRoot = null) =>
    ipcRenderer.invoke('sprite:read-file', filePath, projectRoot),

  // Homepage recent art & folder explorer persistence
  getHomeState: () => ipcRenderer.invoke('home:get-state'),
  recordFolder: (folderPath) => ipcRenderer.invoke('home:record-folder', folderPath),
  removeHomeItem: (payload) => ipcRenderer.invoke('home:remove-item', payload),

  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('menu-action', listener);
    return () => ipcRenderer.removeListener('menu-action', listener);
  },
});
