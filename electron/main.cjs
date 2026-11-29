const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const {
  scanProjectTree,
  saveFolderBible,
  createSubfolder,
  createSpriteFile,
  createDemoProject,
} = require('./projectBible.cjs');
const {
  recordRecentSprite,
  recordProjectFolder,
  removeRecentEntry,
  loadHomeState,
} = require('./recentStore.cjs');

let mainWindow = null;

function sendMenuAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('menu-action', action);
  }
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'New Canvas', accelerator: 'CmdOrCtrl+N', click: () => sendMenuAction('new') },
        { label: 'Open Project Folder...', accelerator: 'CmdOrCtrl+Shift+O', click: () => sendMenuAction('open-folder') },
        { label: 'Open Sprite File...', accelerator: 'CmdOrCtrl+O', click: () => sendMenuAction('open') },
        { type: 'separator' },
        { label: 'Save Project', accelerator: 'CmdOrCtrl+S', click: () => sendMenuAction('save') },
        { label: 'Save Project As...', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendMenuAction('save-as') },
        { label: 'Export PNG...', accelerator: 'CmdOrCtrl+E', click: () => sendMenuAction('export-png') },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => sendMenuAction('undo') },
        { label: 'Redo', accelerator: 'CmdOrCtrl+Y', click: () => sendMenuAction('redo') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Pixel Grid', accelerator: "CmdOrCtrl+'", click: () => sendMenuAction('toggle-grid') },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => sendMenuAction('zoom-in') },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => sendMenuAction('zoom-out') },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1080,
    minHeight: 660,
    backgroundColor: '#111318',
    title: 'PixelForge Desktop',
    webPreferences: {
      // Security best practice: React runs isolated from raw Node.js,
      // communicating only through the explicit bridge in preload.cjs.
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  if (process.argv.includes('--smoke-test')) {
    mainWindow.webContents.once('did-finish-load', async () => {
      try {
        const hasBridge = await mainWindow.webContents.executeJavaScript('Boolean(window.desktopAPI && window.desktopAPI.isElectron)');
        const hasHome = await mainWindow.webContents.executeJavaScript('Boolean(document.querySelector(".home-page"))');
        console.log('SMOKE_CHECK:', JSON.stringify({ hasBridge, hasHome, title: mainWindow.getTitle() }));
        app.exit(hasBridge && hasHome ? 0 : 1);
      } catch (err) {
        console.error('SMOKE_CHECK_FAILED:', err);
        app.exit(1);
      }
    });
  }
}

// --- Node.js Desktop IPC Handlers ---

ipcMain.handle('app:set-title', (_event, title) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle(title);
  }
});

ipcMain.handle('project:open', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open PixelForge Project',
    filters: [{ name: 'PixelForge Project', extensions: ['pxl.json', 'json'] }],
    properties: ['openFile'],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  const filePath = result.filePaths[0];
  const raw = await fs.readFile(filePath, 'utf8');
  await recordRecentSprite(app, filePath);
  return {
    filePath,
    fileName: path.basename(filePath),
    data: JSON.parse(raw),
  };
});

ipcMain.handle('project:save', async (_event, { filePath, projectData, projectRoot }) => {
  let targetPath = filePath;

  if (!targetPath) {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save PixelForge Project',
      defaultPath: 'sprite.pxl.json',
      filters: [{ name: 'PixelForge Project', extensions: ['pxl.json', 'json'] }],
    });

    if (result.canceled || !result.filePath) {
      return null;
    }
    targetPath = result.filePath;
  }

  await fs.writeFile(targetPath, JSON.stringify(projectData, null, 2), 'utf8');
  await recordRecentSprite(app, targetPath, projectRoot || null);
  return {
    filePath: targetPath,
    fileName: path.basename(targetPath),
  };
});

ipcMain.handle('project:export-png', async (_event, { dataUrl, defaultName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Crisp PNG',
    defaultPath: defaultName || 'sprite.png',
    filters: [{ name: 'PNG Image', extensions: ['png'] }],
  });

  if (result.canceled || !result.filePath) {
    return null;
  }

  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  const buffer = Buffer.from(base64, 'base64');
  await fs.writeFile(result.filePath, buffer);

  return {
    filePath: result.filePath,
    fileName: path.basename(result.filePath),
  };
});

// --- Project Folder & Cascading Art Bible IPC Handlers ---

ipcMain.handle('folder:open-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Pixel Art Project Folder',
    properties: ['openDirectory', 'createDirectory'],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  const rootPath = result.filePaths[0];
  await recordProjectFolder(app, rootPath);
  return scanProjectTree(rootPath);
});

ipcMain.handle('folder:create-demo', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose Where to Create "Hero Knight" Sample Project',
    properties: ['openDirectory', 'createDirectory'],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  const demoRoot = await createDemoProject(result.filePaths[0]);
  await recordProjectFolder(app, demoRoot);
  return scanProjectTree(demoRoot);
});

ipcMain.handle('folder:scan', async (_event, rootPath) => {
  if (!rootPath) return null;
  return scanProjectTree(rootPath);
});

ipcMain.handle('folder:save-bible', async (_event, { rootPath, folderPath, bible }) => {
  await saveFolderBible(folderPath, bible);
  return scanProjectTree(rootPath);
});

ipcMain.handle('folder:create-subfolder', async (_event, { rootPath, parentPath, name }) => {
  const createdPath = await createSubfolder(parentPath, name);
  const tree = await scanProjectTree(rootPath);
  return { createdPath, tree };
});

ipcMain.handle('sprite:create-in-folder', async (_event, { rootPath, folderPath, name, effectiveSettings }) => {
  const created = await createSpriteFile(folderPath, name, effectiveSettings);
  await recordRecentSprite(app, created.filePath, rootPath);
  const tree = await scanProjectTree(rootPath);
  return { ...created, tree };
});

ipcMain.handle('sprite:read-file', async (_event, filePath, projectRoot = null) => {
  const raw = await fs.readFile(filePath, 'utf8');
  await recordRecentSprite(app, filePath, projectRoot);
  return {
    filePath,
    fileName: path.basename(filePath),
    data: JSON.parse(raw),
  };
});

// --- Homepage Persistence Handlers ---

ipcMain.handle('home:get-state', async () => {
  return loadHomeState(app);
});

ipcMain.handle('home:record-folder', async (_event, folderPath) => {
  await recordProjectFolder(app, folderPath);
  return loadHomeState(app);
});

ipcMain.handle('home:remove-item', async (_event, { path: targetPath, kind }) => {
  await removeRecentEntry(app, targetPath, kind);
  return loadHomeState(app);
});

app.whenReady().then(() => {
  buildAppMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
