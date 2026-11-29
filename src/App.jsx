import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FolderBiblePanel from './components/FolderBiblePanel.jsx';
import HomePage from './components/HomePage.jsx';
import ProjectSidebar from './components/ProjectSidebar.jsx';
import { GRID_SIZES, PALETTES } from './palettes.js';
import { findFolderByPath, findParentFolderForSprite } from './utils/bibleContext.js';
import {
  applySymmetry,
  bresenhamLine,
  exportPixelsToPngDataUrl,
  floodFill,
  rectOutline,
} from './utils/pixelMath.js';

const TOOLS = [
  { id: 'pencil', label: 'Pencil', shortcut: 'B', icon: '✏️' },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: '🧹' },
  { id: 'bucket', label: 'Fill', shortcut: 'G', icon: '🪣' },
  { id: 'eyedropper', label: 'Picker', shortcut: 'I', icon: '💉' },
  { id: 'line', label: 'Line', shortcut: 'L', icon: '📏' },
  { id: 'rect', label: 'Rect', shortcut: 'R', icon: '⬜' },
];

const MAX_HISTORY = 60;

function defaultCellSizeForGrid(size) {
  if (size <= 8) return 44;
  if (size <= 16) return 26;
  if (size <= 24) return 19;
  if (size <= 32) return 15;
  if (size <= 48) return 10;
  return 8;
}

function createEmptyGrid(size) {
  return new Array(size * size).fill(null);
}

export default function App() {
  const desktopAPI = typeof window !== 'undefined' ? window.desktopAPI : null;
  const isElectron = Boolean(desktopAPI?.isElectron);

  // View Mode & Homepage state
  const [viewMode, setViewMode] = useState('home'); // 'home' | 'editor'
  const [homeState, setHomeState] = useState({ recentSprites: [], projectFolders: [] });

  // Project Folder Art Bible state
  const [projectTree, setProjectTree] = useState(null);
  const [selectedFolderPath, setSelectedFolderPath] = useState(null);
  const [inspectorTab, setInspectorTab] = useState('sprite'); // 'sprite' | 'bible'

  // Active Canvas & Sprite state
  const [gridSize, setGridSize] = useState(16);
  const [pixels, setPixels] = useState(() => createEmptyGrid(16));
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);

  const [tool, setTool] = useState('pencil');
  const [paletteId, setPaletteId] = useState(PALETTES[0].id);
  const [customColors, setCustomColors] = useState([]);
  const [activeColor, setActiveColor] = useState(PALETTES[0].colors[8]);
  const [pickerValue, setPickerValue] = useState(PALETTES[0].colors[8]);

  const [cellSize, setCellSize] = useState(() => defaultCellSizeForGrid(16));
  const [showGrid, setShowGrid] = useState(true);
  const [mirrorX, setMirrorX] = useState(false);
  const [mirrorY, setMirrorY] = useState(false);
  const [tilePreviewMode, setTilePreviewMode] = useState(false);
  const [paletteLocked, setPaletteLocked] = useState(false);
  const [exportScale, setExportScale] = useState(8);

  const [filePath, setFilePath] = useState(null);
  const [fileName, setFileName] = useState('untitled.pxl.json');
  const [isDirty, setIsDirty] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    isElectron ? 'Desktop mode ready (Electron + Node.js IPC)' : 'Browser preview mode'
  );

  const [hoverCoord, setHoverCoord] = useState(null);
  const [shapePreview, setShapePreview] = useState(null);

  const canvasRef = useRef(null);
  const previewCanvasRef = useRef(null);

  const drawingRef = useRef({
    active: false,
    mode: 'draw',
    toolAtStart: 'pencil',
    startCoord: null,
    lastCoord: null,
    snapshotBeforeStroke: null,
    workingPixels: null,
    changed: false,
  });

  const selectedFolder = useMemo(
    () => findFolderByPath(projectTree, selectedFolderPath) || projectTree,
    [projectTree, selectedFolderPath]
  );

  const activeSpriteFolder = useMemo(
    () => findParentFolderForSprite(projectTree, filePath),
    [filePath, projectTree]
  );

  const activePalette = useMemo(() => {
    const base = PALETTES.find((p) => p.id === paletteId) || PALETTES[0];
    return {
      ...base,
      allColors: paletteLocked ? base.colors : [...base.colors, ...customColors],
    };
  }, [paletteId, customColors, paletteLocked]);

  const showToast = useCallback((msg) => {
    setStatusMessage(msg);
  }, []);

  const refreshHomeState = useCallback(async () => {
    if (!desktopAPI?.getHomeState) return;
    const next = await desktopAPI.getHomeState();
    if (next) setHomeState(next);
  }, [desktopAPI]);

  useEffect(() => {
    refreshHomeState();
  }, [refreshHomeState]);

  // Sync native OS window title
  useEffect(() => {
    const projectPrefix = projectTree ? `[${projectTree.name}] ` : '';
    const title = `PixelForge — ${projectPrefix}${fileName}${isDirty ? ' *' : ''}`;
    document.title = title;
    if (desktopAPI?.setTitle) {
      desktopAPI.setTitle(title);
    }
  }, [desktopAPI, fileName, isDirty, projectTree]);

  const commitPixels = useCallback((nextPixels, previousSnapshot) => {
    setHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), previousSnapshot]);
    setFuture([]);
    setPixels(nextPixels);
    setIsDirty(true);
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setFuture((f) => [pixels, ...f]);
      setPixels(previous);
      setIsDirty(true);
      showToast('Undo');
      return prev.slice(0, -1);
    });
  }, [pixels, showToast]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setHistory((h) => [...h, pixels]);
      setPixels(next);
      setIsDirty(true);
      showToast('Redo');
      return prev.slice(1);
    });
  }, [pixels, showToast]);

  const handleNewCanvas = useCallback(
    (nextSize = gridSize) => {
      setGridSize(nextSize);
      setPixels(createEmptyGrid(nextSize));
      setHistory([]);
      setFuture([]);
      setCellSize(defaultCellSizeForGrid(nextSize));
      setFilePath(null);
      setFileName('untitled.pxl.json');
      setIsDirty(false);
      showToast(`New ${nextSize}×${nextSize} canvas`);
    },
    [gridSize, showToast]
  );

  const handleClearCanvas = useCallback(() => {
    if (pixels.every((p) => p === null)) return;
    commitPixels(createEmptyGrid(gridSize), pixels);
    showToast('Canvas cleared');
  }, [commitPixels, gridSize, pixels, showToast]);

  const handleZoom = useCallback((delta) => {
    setCellSize((prev) => Math.max(4, Math.min(56, prev + delta)));
  }, []);

  const applyFolderRulesToCanvas = useCallback(
    (effectiveSettings) => {
      if (!effectiveSettings) return;
      const nextPaletteId = effectiveSettings.paletteId;
      const foundPalette = PALETTES.find((p) => p.id === nextPaletteId);
      if (foundPalette) {
        setPaletteId(foundPalette.id);
        if (!foundPalette.colors.includes(activeColor)) {
          setActiveColor(foundPalette.colors[0]);
          setPickerValue(foundPalette.colors[0]);
        }
      }
      setTilePreviewMode(Boolean(effectiveSettings.tileMode));
      setPaletteLocked(Boolean(effectiveSettings.paletteLock));
      showToast('Applied folder Art Bible rules to canvas');
    },
    [activeColor, showToast]
  );

  const loadSpriteIntoEditor = useCallback(
    ({ filePath: loadedPath, fileName: loadedName, data }, folderRules = null) => {
      setGridSize(data.gridSize);
      setPixels(data.pixels);
      setHistory([]);
      setFuture([]);
      setCellSize(defaultCellSizeForGrid(data.gridSize));

      const targetPaletteId =
        folderRules?.paletteId ||
        (data.paletteId && PALETTES.some((p) => p.id === data.paletteId) ? data.paletteId : null);

      if (targetPaletteId) {
        const found = PALETTES.find((p) => p.id === targetPaletteId);
        setPaletteId(targetPaletteId);
        if (found && !found.colors.includes(activeColor)) {
          setActiveColor(found.colors[0]);
          setPickerValue(found.colors[0]);
        }
      }

      setCustomColors(Array.isArray(data.customColors) ? data.customColors : []);
      setTilePreviewMode(Boolean(folderRules?.tileMode));
      setPaletteLocked(Boolean(folderRules?.paletteLock));
      setFilePath(loadedPath);
      setFileName(loadedName);
      setIsDirty(false);
    },
    [activeColor]
  );

  // --- Single-File I/O ---
  const handleOpenProject = useCallback(async () => {
    if (!desktopAPI?.openProject) {
      showToast('Open via native dialog requires Electron desktop mode');
      return;
    }

    const res = await desktopAPI.openProject();
    if (!res) return;

    const { data, fileName: openedName } = res;
    if (!data || !Array.isArray(data.pixels) || typeof data.gridSize !== 'number') {
      showToast('Invalid sprite file format');
      return;
    }

    loadSpriteIntoEditor(res);
    setViewMode('editor');
    refreshHomeState();
    showToast(`Opened ${openedName}`);
  }, [desktopAPI, loadSpriteIntoEditor, refreshHomeState, showToast]);

  const handleSaveProject = useCallback(
    async (forceSaveAs = false) => {
      const projectData = {
        version: 1,
        gridSize,
        paletteId,
        customColors,
        pixels,
      };

      if (!desktopAPI?.saveProject) {
        const blob = new Blob([JSON.stringify(projectData, null, 2)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        setIsDirty(false);
        showToast(`Downloaded ${fileName}`);
        return true;
      }

      const res = await desktopAPI.saveProject({
        filePath: forceSaveAs ? null : filePath,
        projectData,
        projectRoot: projectTree?.path || null,
      });
      if (!res) return false;

      setFilePath(res.filePath);
      setFileName(res.fileName);
      setIsDirty(false);
      showToast(`Saved ${res.fileName}`);

      // Refresh folder thumbnails and recent list
      if (projectTree && desktopAPI.scanProjectFolder) {
        const refreshed = await desktopAPI.scanProjectFolder(projectTree.path);
        if (refreshed) setProjectTree(refreshed);
      }
      refreshHomeState();
      return true;
    },
    [
      customColors,
      desktopAPI,
      fileName,
      filePath,
      gridSize,
      paletteId,
      pixels,
      projectTree,
      refreshHomeState,
      showToast,
    ]
  );

  const handleExportPng = useCallback(async () => {
    const dataUrl = exportPixelsToPngDataUrl(pixels, gridSize, gridSize, exportScale);
    const suggestedName = fileName.replace(/\.pxl\.json$|\.json$/i, '') + `_${exportScale}x.png`;

    if (!desktopAPI?.exportPng) {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = suggestedName;
      a.click();
      showToast(`Downloaded ${suggestedName}`);
      return;
    }

    const res = await desktopAPI.exportPng({
      dataUrl,
      defaultName: suggestedName,
    });
    if (!res) return;
    showToast(`Exported ${res.fileName} (${gridSize * exportScale}×${gridSize * exportScale}px)`);
  }, [desktopAPI, exportScale, fileName, gridSize, pixels, showToast]);

  // --- Folder Art Bible Operations ---
  const handleOpenProjectFolder = useCallback(async () => {
    if (!desktopAPI?.openProjectFolder) return;
    const tree = await desktopAPI.openProjectFolder();
    if (!tree) return;
    setProjectTree(tree);
    setSelectedFolderPath(tree.path);
    setInspectorTab('bible');
    setViewMode('editor');
    applyFolderRulesToCanvas(tree.effectiveSettings);
    refreshHomeState();
    showToast(`Opened project folder "${tree.name}"`);
  }, [applyFolderRulesToCanvas, desktopAPI, refreshHomeState, showToast]);

  const handleCreateDemoProject = useCallback(async () => {
    if (!desktopAPI?.createDemoProject) return;
    const tree = await desktopAPI.createDemoProject();
    if (!tree) return;
    setProjectTree(tree);
    setSelectedFolderPath(tree.path);
    setInspectorTab('bible');
    setViewMode('editor');
    applyFolderRulesToCanvas(tree.effectiveSettings);
    refreshHomeState();
    showToast('Created "Hero Knight" sample Art Bible project!');
  }, [applyFolderRulesToCanvas, desktopAPI, refreshHomeState, showToast]);

  const handleRefreshFolder = useCallback(async () => {
    if (!projectTree || !desktopAPI?.scanProjectFolder) return;
    const refreshed = await desktopAPI.scanProjectFolder(projectTree.path);
    if (refreshed) {
      setProjectTree(refreshed);
      showToast('Rescanned project folders');
    }
  }, [desktopAPI, projectTree, showToast]);

  const handleSelectFolder = useCallback((folderPath) => {
    setSelectedFolderPath(folderPath);
    setInspectorTab('bible');
  }, []);

  const handleSaveFolderBible = useCallback(
    async (folderPath, bible) => {
      if (!projectTree || !desktopAPI?.saveFolderBible) return;
      const refreshed = await desktopAPI.saveFolderBible({
        rootPath: projectTree.path,
        folderPath,
        bible,
      });
      setProjectTree(refreshed);
      const updatedNode = findFolderByPath(refreshed, folderPath);
      if (updatedNode && activeSpriteFolder?.path === folderPath) {
        applyFolderRulesToCanvas(updatedNode.effectiveSettings);
      }
      showToast(`Saved Art Bible for "${updatedNode?.name || 'folder'}"`);
    },
    [activeSpriteFolder?.path, applyFolderRulesToCanvas, desktopAPI, projectTree, showToast]
  );

  const handleCreateSubfolder = useCallback(
    async (parentPath, name) => {
      if (!projectTree || !desktopAPI?.createSubfolder) return;
      try {
        const { createdPath, tree } = await desktopAPI.createSubfolder({
          rootPath: projectTree.path,
          parentPath,
          name,
        });
        setProjectTree(tree);
        setSelectedFolderPath(createdPath);
        setInspectorTab('bible');
        showToast(`Created subfolder "${name}"`);
      } catch (err) {
        showToast(err.message || 'Could not create subfolder');
      }
    },
    [desktopAPI, projectTree, showToast]
  );

  const handleSelectSpriteFromTree = useCallback(
    async (spriteItem) => {
      if (!desktopAPI?.readSpriteFile) return;
      if (isDirty) {
        await handleSaveProject(false);
      }
      const res = await desktopAPI.readSpriteFile(spriteItem.path, projectTree?.path || null);
      const parentFolder = findParentFolderForSprite(projectTree, spriteItem.path);
      loadSpriteIntoEditor(res, parentFolder?.effectiveSettings);
      setInspectorTab('sprite');
      setViewMode('editor');
      refreshHomeState();
      showToast(`Editing ${res.fileName}`);
    },
    [desktopAPI, handleSaveProject, isDirty, loadSpriteIntoEditor, projectTree, refreshHomeState, showToast]
  );

  const handleCreateSpriteInFolder = useCallback(
    async (folderNode, name) => {
      if (!projectTree || !desktopAPI?.createSpriteInFolder) return;
      try {
        if (isDirty) {
          await handleSaveProject(false);
        }
        const res = await desktopAPI.createSpriteInFolder({
          rootPath: projectTree.path,
          folderPath: folderNode.path,
          name,
          effectiveSettings: folderNode.effectiveSettings,
        });
        setProjectTree(res.tree);
        loadSpriteIntoEditor(res, folderNode.effectiveSettings);
        setInspectorTab('sprite');
        setViewMode('editor');
        refreshHomeState();
        showToast(
          `Created ${res.fileName} (${folderNode.effectiveSettings.gridSize}×${folderNode.effectiveSettings.gridSize})`
        );
      } catch (err) {
        showToast(err.message || 'Could not create sprite');
      }
    },
    [desktopAPI, handleSaveProject, isDirty, loadSpriteIntoEditor, projectTree, refreshHomeState, showToast]
  );

  // --- Homepage Navigation Handlers ---
  const handleGoHome = useCallback(() => {
    setViewMode('home');
    refreshHomeState();
  }, [refreshHomeState]);

  const handleHomeNewCanvas = useCallback(() => {
    handleNewCanvas(16);
    setViewMode('editor');
  }, [handleNewCanvas]);

  const handleHomeOpenFolderInEditor = useCallback(
    async (rootPath, targetFolderPath) => {
      if (!desktopAPI?.scanProjectFolder) return;
      const tree = await desktopAPI.scanProjectFolder(rootPath);
      if (!tree) return;
      if (desktopAPI.recordFolder) {
        await desktopAPI.recordFolder(rootPath);
      }
      setProjectTree(tree);
      setSelectedFolderPath(targetFolderPath || rootPath);
      setInspectorTab('bible');
      setViewMode('editor');
      const targetNode = findFolderByPath(tree, targetFolderPath) || tree;
      applyFolderRulesToCanvas(targetNode.effectiveSettings);
      refreshHomeState();
      showToast(`Opened "${targetNode.name}"`);
    },
    [applyFolderRulesToCanvas, desktopAPI, refreshHomeState, showToast]
  );

  const handleHomeOpenRecentSprite = useCallback(
    async (spriteItem) => {
      if (!desktopAPI?.readSpriteFile) return;
      let loadedTree = null;
      if (spriteItem.projectRoot && desktopAPI.scanProjectFolder) {
        loadedTree = await desktopAPI.scanProjectFolder(spriteItem.projectRoot);
        if (loadedTree) setProjectTree(loadedTree);
      }
      const res = await desktopAPI.readSpriteFile(spriteItem.path, spriteItem.projectRoot || null);
      const parentFolder = loadedTree
        ? findParentFolderForSprite(loadedTree, spriteItem.path)
        : null;
      loadSpriteIntoEditor(res, parentFolder?.effectiveSettings);
      if (parentFolder) setSelectedFolderPath(parentFolder.path);
      setInspectorTab('sprite');
      setViewMode('editor');
      refreshHomeState();
      showToast(`Editing ${res.fileName}`);
    },
    [desktopAPI, loadSpriteIntoEditor, refreshHomeState, showToast]
  );

  const handleHomeOpenSpriteFromTree = useCallback(
    async (rootPath, spriteItem) => {
      if (!desktopAPI?.scanProjectFolder || !desktopAPI?.readSpriteFile) return;
      const tree = await desktopAPI.scanProjectFolder(rootPath);
      if (tree) setProjectTree(tree);
      if (desktopAPI.recordFolder) {
        await desktopAPI.recordFolder(rootPath);
      }
      const res = await desktopAPI.readSpriteFile(spriteItem.path, rootPath);
      const parentFolder = tree ? findParentFolderForSprite(tree, spriteItem.path) : null;
      loadSpriteIntoEditor(res, parentFolder?.effectiveSettings);
      if (parentFolder) setSelectedFolderPath(parentFolder.path);
      setInspectorTab('sprite');
      setViewMode('editor');
      refreshHomeState();
      showToast(`Editing ${res.fileName}`);
    },
    [desktopAPI, loadSpriteIntoEditor, refreshHomeState, showToast]
  );

  const handleRemoveHomeItem = useCallback(
    async (targetPath, kind) => {
      if (!desktopAPI?.removeHomeItem) return;
      const next = await desktopAPI.removeHomeItem({ path: targetPath, kind });
      if (next) setHomeState(next);
    },
    [desktopAPI]
  );

  // Listen to native Electron OS menu actions
  useEffect(() => {
    if (!desktopAPI?.onMenuAction) return undefined;
    return desktopAPI.onMenuAction((action) => {
      switch (action) {
        case 'new':
          handleNewCanvas(gridSize);
          break;
        case 'open-folder':
          handleOpenProjectFolder();
          break;
        case 'open':
          handleOpenProject();
          break;
        case 'save':
          handleSaveProject(false);
          break;
        case 'save-as':
          handleSaveProject(true);
          break;
        case 'export-png':
          handleExportPng();
          break;
        case 'undo':
          handleUndo();
          break;
        case 'redo':
          handleRedo();
          break;
        case 'toggle-grid':
          setShowGrid((g) => !g);
          break;
        case 'zoom-in':
          handleZoom(4);
          break;
        case 'zoom-out':
          handleZoom(-4);
          break;
        default:
          break;
      }
    });
  }, [
    desktopAPI,
    gridSize,
    handleExportPng,
    handleNewCanvas,
    handleOpenProject,
    handleOpenProjectFolder,
    handleRedo,
    handleSaveProject,
    handleUndo,
    handleZoom,
  ]);

  // Keyboard shortcuts inside the editor
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') {
        return;
      }

      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (ctrl) return;

      switch (e.key.toLowerCase()) {
        case 'b':
          setTool('pencil');
          break;
        case 'e':
          setTool('eraser');
          break;
        case 'g':
          setTool('bucket');
          break;
        case 'i':
          setTool('eyedropper');
          break;
        case 'l':
          setTool('line');
          break;
        case 'r':
          setTool('rect');
          break;
        case 'x':
          setMirrorX((v) => !v);
          break;
        case 'y':
          setMirrorY((v) => !v);
          break;
        case '[':
          handleZoom(-4);
          break;
        case ']':
          handleZoom(4);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo, handleZoom]);

  // Render main interactive canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const totalSize = gridSize * cellSize;
    canvas.width = totalSize;
    canvas.height = totalSize;

    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#1f232c' : '#262b36';
        ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
      }
    }

    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const color = pixels[y * gridSize + x];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
      }
    }

    if (shapePreview && shapePreview.points.length > 0) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = shapePreview.color || '#ffffff';
      for (const [px, py] of shapePreview.points) {
        ctx.fillRect(px * cellSize, py * cellSize, cellSize, cellSize);
      }
      ctx.restore();
    }

    if (showGrid && cellSize >= 6) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < gridSize; i++) {
        const pos = i * cellSize + 0.5;
        ctx.moveTo(pos, 0);
        ctx.lineTo(pos, totalSize);
        ctx.moveTo(0, pos);
        ctx.lineTo(totalSize, pos);
      }
      ctx.stroke();
    }

    if (mirrorX || mirrorY) {
      ctx.save();
      ctx.strokeStyle = 'rgba(86, 182, 255, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      if (mirrorX) {
        const midX = (gridSize / 2) * cellSize;
        ctx.beginPath();
        ctx.moveTo(midX, 0);
        ctx.lineTo(midX, totalSize);
        ctx.stroke();
      }
      if (mirrorY) {
        const midY = (gridSize / 2) * cellSize;
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(totalSize, midY);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (hoverCoord) {
      const hoverPoints = applySymmetry(
        [[hoverCoord.x, hoverCoord.y]],
        gridSize,
        gridSize,
        mirrorX && tool !== 'eyedropper',
        mirrorY && tool !== 'eyedropper'
      );
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      for (const [hx, hy] of hoverPoints) {
        ctx.strokeRect(hx * cellSize + 1, hy * cellSize + 1, cellSize - 2, cellSize - 2);
      }
      ctx.restore();
    }
  }, [cellSize, gridSize, hoverCoord, mirrorX, mirrorY, pixels, shapePreview, showGrid, tool, viewMode]);

  // Render live Sprite Preview (1x or 3x3 seamless tile grid when tilePreviewMode is enabled)
  useEffect(() => {
    const preview = previewCanvasRef.current;
    if (!preview) return;
    const size = 144;
    preview.width = size;
    preview.height = size;
    const ctx = preview.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);

    const check = 8;
    for (let y = 0; y < size / check; y++) {
      for (let x = 0; x < size / check; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#1b1e26' : '#222630';
        ctx.fillRect(x * check, y * check, check, check);
      }
    }

    const repeats = tilePreviewMode ? 3 : 1;
    const tileDrawSize = size / repeats;
    const scale = tileDrawSize / gridSize;

    for (let ry = 0; ry < repeats; ry++) {
      for (let rx = 0; rx < repeats; rx++) {
        const offsetX = rx * tileDrawSize;
        const offsetY = ry * tileDrawSize;
        for (let y = 0; y < gridSize; y++) {
          for (let x = 0; x < gridSize; x++) {
            const color = pixels[y * gridSize + x];
            if (!color) continue;
            ctx.fillStyle = color;
            ctx.fillRect(
              Math.floor(offsetX + x * scale),
              Math.floor(offsetY + y * scale),
              Math.ceil(scale),
              Math.ceil(scale)
            );
          }
        }
      }
    }
  }, [gridSize, inspectorTab, pixels, tilePreviewMode, viewMode]);

  const getCoordFromEvent = useCallback(
    (e) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - rect.left) / cellSize);
      const y = Math.floor((e.clientY - rect.top) / cellSize);
      if (x < 0 || x >= gridSize || y < 0 || y >= gridSize) return null;
      return { x, y };
    },
    [cellSize, gridSize]
  );

  const paintPoints = useCallback(
    (working, points, colorValue) => {
      const mirrored = applySymmetry(points, gridSize, gridSize, mirrorX, mirrorY);
      let modified = false;
      for (const [px, py] of mirrored) {
        const idx = py * gridSize + px;
        if (working[idx] !== colorValue) {
          working[idx] = colorValue;
          modified = true;
        }
      }
      return modified;
    },
    [gridSize, mirrorX, mirrorY]
  );

  const handlePointerDown = (e) => {
    const coord = getCoordFromEvent(e);
    if (!coord) return;

    if (e.altKey || tool === 'eyedropper') {
      const picked = pixels[coord.y * gridSize + coord.x];
      if (picked) {
        setActiveColor(picked);
        setPickerValue(picked);
        showToast(`Picked ${picked.toUpperCase()}`);
      } else {
        showToast('Transparent pixel');
      }
      return;
    }

    const isRightClick = e.button === 2;
    const effectiveTool = isRightClick ? 'eraser' : tool;

    if (effectiveTool === 'bucket') {
      const filled = floodFill(pixels, gridSize, gridSize, coord.x, coord.y, activeColor);
      if (filled) {
        commitPixels(filled, pixels);
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);

    if (effectiveTool === 'line' || effectiveTool === 'rect') {
      drawingRef.current = {
        active: true,
        mode: 'shape',
        toolAtStart: effectiveTool,
        startCoord: coord,
        lastCoord: coord,
        snapshotBeforeStroke: pixels,
        workingPixels: null,
        changed: false,
      };
      const pts = applySymmetry([[coord.x, coord.y]], gridSize, gridSize, mirrorX, mirrorY);
      setShapePreview({ points: pts, color: activeColor });
      return;
    }

    const paintColor = effectiveTool === 'eraser' ? null : activeColor;
    const working = pixels.slice();
    const changed = paintPoints(working, [[coord.x, coord.y]], paintColor);

    drawingRef.current = {
      active: true,
      mode: effectiveTool === 'eraser' ? 'erase' : 'draw',
      toolAtStart: effectiveTool,
      startCoord: coord,
      lastCoord: coord,
      snapshotBeforeStroke: pixels,
      workingPixels: working,
      changed,
    };

    if (changed) {
      setPixels(working);
    }
  };

  const handlePointerMove = (e) => {
    const coord = getCoordFromEvent(e);
    setHoverCoord(coord);

    const state = drawingRef.current;
    if (!state.active || !coord) return;

    if (state.mode === 'shape') {
      const rawPoints =
        state.toolAtStart === 'line'
          ? bresenhamLine(state.startCoord.x, state.startCoord.y, coord.x, coord.y)
          : rectOutline(state.startCoord.x, state.startCoord.y, coord.x, coord.y);
      const mirrored = applySymmetry(rawPoints, gridSize, gridSize, mirrorX, mirrorY);
      setShapePreview({ points: mirrored, color: activeColor });
      state.lastCoord = coord;
      return;
    }

    const paintColor = state.mode === 'erase' ? null : activeColor;
    const linePoints = bresenhamLine(state.lastCoord.x, state.lastCoord.y, coord.x, coord.y);
    const modified = paintPoints(state.workingPixels, linePoints, paintColor);
    state.lastCoord = coord;

    if (modified) {
      state.changed = true;
      setPixels(state.workingPixels.slice());
    }
  };

  const finishStroke = () => {
    const state = drawingRef.current;
    if (!state.active) return;

    if (state.mode === 'shape' && shapePreview) {
      const next = state.snapshotBeforeStroke.slice();
      let modified = false;
      for (const [px, py] of shapePreview.points) {
        const idx = py * gridSize + px;
        if (next[idx] !== activeColor) {
          next[idx] = activeColor;
          modified = true;
        }
      }
      setShapePreview(null);
      if (modified) {
        commitPixels(next, state.snapshotBeforeStroke);
      }
    } else if (state.changed && state.workingPixels) {
      commitPixels(state.workingPixels, state.snapshotBeforeStroke);
    }

    drawingRef.current.active = false;
  };

  const handleAddCustomColor = () => {
    if (paletteLocked) {
      showToast('Palette is locked by the Folder Art Bible');
      return;
    }
    const normalized = pickerValue.toLowerCase();
    setActiveColor(normalized);
    if (!activePalette.allColors.includes(normalized)) {
      setCustomColors((prev) => [...prev, normalized]);
      showToast(`Added ${normalized.toUpperCase()} to palette`);
    }
  };

  const handleWheel = (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      e.preventDefault();
      handleZoom(e.deltaY < 0 ? 2 : -2);
    }
  };

  const bibleTargetFolder = activeSpriteFolder || selectedFolder;

  return (
    <div className="app-shell">
      {/* Top Toolbar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <span className="brand-dot" />
            <strong>PixelForge</strong>
            <span className={`env-badge ${isElectron ? 'desktop' : 'web'}`}>
              {isElectron ? 'Electron + Node.js' : 'Browser'}
            </span>
          </div>

          <div className="nav-pills">
            <button
              className={`nav-pill ${viewMode === 'home' ? 'active' : ''}`}
              onClick={handleGoHome}
            >
              🏠 Home
            </button>
            <button
              className={`nav-pill ${viewMode === 'editor' ? 'active' : ''}`}
              onClick={() => setViewMode('editor')}
            >
              🎨 Studio
            </button>
          </div>

          {viewMode === 'editor' && (
            <>
              <div className="divider" />

              <label className="inline-control">
                <span>Grid</span>
                <select
                  value={gridSize}
                  onChange={(e) => handleNewCanvas(Number(e.target.value))}
                  title="Reset standalone canvas to a new pixel grid size"
                >
                  {GRID_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}×{s}
                    </option>
                  ))}
                </select>
              </label>

              <button className="btn" onClick={() => handleNewCanvas(gridSize)} title="New blank canvas">
                New
              </button>
              <button className="btn" onClick={handleOpenProject} title="Open standalone .pxl.json sprite">
                Open
              </button>
              <button className="btn" onClick={() => handleSaveProject(false)} title="Save sprite (Ctrl+S)">
                Save{isDirty ? '*' : ''}
              </button>
            </>
          )}
        </div>

        {viewMode === 'editor' && (
          <>
            <div className="topbar-center">
              <button className="btn" onClick={handleUndo} disabled={history.length === 0} title="Undo (Ctrl+Z)">
                ↶ Undo
              </button>
              <button className="btn" onClick={handleRedo} disabled={future.length === 0} title="Redo (Ctrl+Y)">
                ↷ Redo
              </button>

              <div className="divider" />

              <button
                className={`btn toggle ${mirrorX ? 'active' : ''}`}
                onClick={() => setMirrorX((v) => !v)}
                title="Mirror Horizontal (X)"
              >
                ⇆ Mirror X
              </button>
              <button
                className={`btn toggle ${mirrorY ? 'active' : ''}`}
                onClick={() => setMirrorY((v) => !v)}
                title="Mirror Vertical (Y)"
              >
                ⇅ Mirror Y
              </button>
              <button
                className={`btn toggle ${showGrid ? 'active' : ''}`}
                onClick={() => setShowGrid((v) => !v)}
                title="Toggle Pixel Grid"
              >
                # Grid
              </button>
            </div>

            <div className="topbar-right">
              <div className="zoom-group">
                <button className="btn" onClick={() => handleZoom(-4)} title="Zoom Out ([)">
                  −
                </button>
                <span className="zoom-label">{cellSize}px</span>
                <button className="btn" onClick={() => handleZoom(4)} title="Zoom In (])">
                  +
                </button>
              </div>

              <div className="divider" />

              <label className="inline-control">
                <span>Scale</span>
                <select value={exportScale} onChange={(e) => setExportScale(Number(e.target.value))}>
                  <option value={1}>1×</option>
                  <option value={4}>4×</option>
                  <option value={8}>8×</option>
                  <option value={16}>16×</option>
                </select>
              </label>
              <button className="btn primary" onClick={handleExportPng} title="Export crisp PNG (Ctrl+E)">
                Export PNG
              </button>
            </div>
          </>
        )}
      </header>

      {viewMode === 'home' ? (
        <HomePage
          isElectron={isElectron}
          homeState={homeState}
          onNewCanvas={handleHomeNewCanvas}
          onOpenFolderDialog={handleOpenProjectFolder}
          onCreateDemoProject={handleCreateDemoProject}
          onOpenStandaloneSprite={handleOpenProject}
          onOpenRecentSprite={handleHomeOpenRecentSprite}
          onOpenFolderInEditor={handleHomeOpenFolderInEditor}
          onOpenSpriteFromTree={handleHomeOpenSpriteFromTree}
          onRemoveHomeItem={handleRemoveHomeItem}
          onRefreshHome={refreshHomeState}
        />
      ) : (
        /* Main 4-Pane Workspace */
        <div className="workspace">
        {/* Column 1: Project Folder Tree & Sprites */}
        <ProjectSidebar
          isElectron={isElectron}
          projectTree={projectTree}
          selectedFolder={selectedFolder}
          activeFilePath={filePath}
          onOpenFolder={handleOpenProjectFolder}
          onCreateDemoProject={handleCreateDemoProject}
          onRefreshFolder={handleRefreshFolder}
          onSelectFolder={handleSelectFolder}
          onSelectSprite={handleSelectSpriteFromTree}
          onCreateSubfolder={handleCreateSubfolder}
          onCreateSprite={handleCreateSpriteInFolder}
        />

        {/* Column 2: Drawing Tools */}
        <aside className="tool-rail">
          <div className="panel-title">Tools</div>
          <div className="tool-list">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                className={`tool-btn ${tool === t.id ? 'selected' : ''}`}
                onClick={() => setTool(t.id)}
                title={`${t.label} (${t.shortcut})`}
              >
                <span className="tool-icon">{t.icon}</span>
                <span className="tool-name">{t.label}</span>
                <kbd>{t.shortcut}</kbd>
              </button>
            ))}
          </div>

          <div className="tool-spacer" />

          <button className="btn danger full-width" onClick={handleClearCanvas}>
            Clear Canvas
          </button>

          <div className="tips-box">
            <div><strong>Right-click</strong>: Erase</div>
            <div><strong>Alt+click</strong>: Pick color</div>
            <div><strong>Ctrl+Wheel</strong>: Zoom</div>
          </div>
        </aside>

        {/* Column 3: Pixel Canvas Stage */}
        <main className="canvas-stage" onWheel={handleWheel}>
          {bibleTargetFolder && (
            <div className="canvas-context-banner">
              <span>
                📁 <strong>{bibleTargetFolder.relativePath || bibleTargetFolder.name}</strong>
              </span>
              <span className="banner-pills">
                <span>{bibleTargetFolder.effectiveSettings.gridSize}×{bibleTargetFolder.effectiveSettings.gridSize}</span>
                <span>{bibleTargetFolder.effectiveSettings.outlineStyle}</span>
                <span>{bibleTargetFolder.effectiveSettings.lightingDirection}</span>
                {paletteLocked && <span className="lock-pill">🔒 Palette Locked</span>}
                {tilePreviewMode && <span className="tile-pill">3×3 Tile</span>}
              </span>
            </div>
          )}

          <div className="canvas-frame">
            <canvas
              ref={canvasRef}
              className="pixel-canvas"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
              onPointerLeave={() => setHoverCoord(null)}
            />
          </div>
        </main>

        {/* Column 4: Tabbed Inspector (Sprite/Palette OR Folder Bible) */}
        <aside className="inspector">
          <div className="inspector-tabs">
            <button
              className={`inspector-tab ${inspectorTab === 'sprite' ? 'active' : ''}`}
              onClick={() => setInspectorTab('sprite')}
            >
              Sprite & Palette
            </button>
            <button
              className={`inspector-tab ${inspectorTab === 'bible' ? 'active' : ''}`}
              onClick={() => setInspectorTab('bible')}
            >
              Folder Bible
            </button>
          </div>

          {inspectorTab === 'sprite' ? (
            <>
              <section className="panel-section">
                <div className="panel-header-row">
                  <span className="panel-title">Live Preview</span>
                  <button
                    className={`btn compact toggle ${tilePreviewMode ? 'active' : ''}`}
                    onClick={() => setTilePreviewMode((v) => !v)}
                    title="Toggle 3×3 seamless tile preview"
                  >
                    {tilePreviewMode ? '3×3 Tile' : '1×1'}
                  </button>
                </div>
                <div className="preview-box">
                  <canvas ref={previewCanvasRef} className="preview-canvas" />
                </div>
                <div className="preview-meta">
                  {gridSize}×{gridSize} native • Export {gridSize * exportScale}×
                  {gridSize * exportScale}px
                </div>
              </section>

              <section className="panel-section">
                <div className="panel-header-row">
                  <span className="panel-title">Palette</span>
                  <select
                    className="palette-select"
                    value={paletteId}
                    disabled={paletteLocked}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPaletteId(nextId);
                      const found = PALETTES.find((p) => p.id === nextId);
                      if (found?.colors[0]) {
                        setActiveColor(found.colors[0]);
                        setPickerValue(found.colors[0]);
                      }
                    }}
                    title={paletteLocked ? 'Locked by Folder Art Bible' : 'Select palette'}
                  >
                    {PALETTES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {paletteLocked && (
                  <div className="palette-lock-notice">
                    🔒 Locked to folder Art Bible ({activePalette.name})
                  </div>
                )}

                <div className="active-color-row">
                  <div className="active-swatch" style={{ backgroundColor: activeColor }} />
                  <div className="active-color-info">
                    <span className="hex-code">{activeColor.toUpperCase()}</span>
                    <span className="sub-label">Active color</span>
                  </div>
                </div>

                <div className="swatch-grid">
                  {activePalette.allColors.map((color) => (
                    <button
                      key={color}
                      className={`swatch ${
                        activeColor.toLowerCase() === color.toLowerCase() ? 'selected' : ''
                      }`}
                      style={{ backgroundColor: color }}
                      onClick={() => {
                        setActiveColor(color);
                        setPickerValue(color);
                        if (tool === 'eraser') setTool('pencil');
                      }}
                      title={color.toUpperCase()}
                    />
                  ))}
                </div>

                {!paletteLocked && (
                  <div className="custom-color-row">
                    <input
                      type="color"
                      value={pickerValue}
                      onChange={(e) => {
                        setPickerValue(e.target.value);
                        setActiveColor(e.target.value);
                      }}
                      title="Pick custom color"
                    />
                    <button className="btn full-width" onClick={handleAddCustomColor}>
                      + Add Swatch
                    </button>
                  </div>
                )}
              </section>
            </>
          ) : (
            <FolderBiblePanel
              folderNode={selectedFolder}
              activeFileName={filePath ? fileName : null}
              onSaveFolderBible={handleSaveFolderBible}
              onApplyRulesToCanvas={applyFolderRulesToCanvas}
              onCopySuccess={showToast}
            />
          )}
        </aside>
        </div>
      )}

      {/* Bottom Status Bar */}
      <footer className="statusbar">
        <span>{statusMessage}</span>
        <span>
          {hoverCoord ? `X: ${hoverCoord.x}, Y: ${hoverCoord.y}` : 'X: —, Y: —'} • {gridSize}×
          {gridSize} • {fileName}
        </span>
      </footer>
    </div>
  );
}
