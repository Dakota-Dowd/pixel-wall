# PixelForge Desktop

A basic desktop pixel art editor built with **React** (UI) and **Node.js + Electron** (native desktop shell & file I/O).

## How a React + Node.js Desktop App Works

Unlike a normal website, Electron runs **two separate processes**:

1. **Main Process (`electron/main.cjs`) — Pure Node.js**
   - Creates the native OS window (`BrowserWindow`) and top menu bar (`File`, `Edit`, `View`).
   - Has full Node.js access (`fs/promises`, native OS `dialog.showOpenDialog` / `dialog.showSaveDialog`).
   - Listens for requests from React via `ipcMain.handle(...)`.

2. **Preload Script (`electron/preload.cjs`) — The Bridge**
   - Uses `contextBridge.exposeInMainWorld('desktopAPI', ...)` to safely expose only specific desktop functions (`openProject`, `saveProject`, `exportPng`, `setTitle`) to the React UI.

3. **Renderer Process (`src/App.jsx`) — React + HTML5 Canvas**
   - Renders the pixel editor UI inside the desktop window.
   - Calls `window.desktopAPI.saveProject(...)` when you click **Save**, which triggers Node.js to write directly to your hard drive.

## Features

- **Grid Sizes**: `8×8`, `16×16`, `24×24`, `32×32`, `48×48`, `64×64`
- **Tools**: Pencil (`B`), Eraser (`E`), Flood Fill (`G`), Eyedropper (`I`), Line (`L`), Rectangle (`R`)
- **Symmetry**: Mirror X (`X`) & Mirror Y (`Y`) with live guide lines
- **Palettes**: PICO-8, Sweetie 16, Game Boy, Fantasy 16 + custom color swatches
- **Undo / Redo**: `Ctrl+Z` / `Ctrl+Y`
- **Live Sprite Preview**: Real-time preview without grid lines
- **Native Desktop File I/O**: Save/Open `.pxl.json` projects & export crisp nearest-neighbor PNGs at `1×`, `4×`, `8×`, or `16×` scale

## Running the App

```bash
npm install
npm run dev
```

Or build and run the production bundle:

```bash
npm start
```
