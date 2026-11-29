const path = require('node:path');
const fs = require('node:fs/promises');
const { scanProjectTree } = require('./projectBible.cjs');

const MAX_RECENT_SPRITES = 16;
const MAX_PROJECT_FOLDERS = 12;

function getStateFilePath(app) {
  return path.join(app.getPath('userData'), 'pixelforge-home.json');
}

async function readStore(app) {
  try {
    const raw = await fs.readFile(getStateFilePath(app), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      recentSprites: Array.isArray(parsed.recentSprites) ? parsed.recentSprites : [],
      projectFolders: Array.isArray(parsed.projectFolders) ? parsed.projectFolders : [],
    };
  } catch {
    return { recentSprites: [], projectFolders: [] };
  }
}

async function writeStore(app, state) {
  const filePath = getStateFilePath(app);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(state, null, 2), 'utf8');
}

async function recordRecentSprite(app, spritePath, projectRoot = null) {
  if (!spritePath) return;
  const state = await readStore(app);
  const filtered = state.recentSprites.filter((item) => item.path !== spritePath);
  const updated = [
    {
      path: spritePath,
      name: path.basename(spritePath),
      folderName: path.basename(path.dirname(spritePath)),
      projectRoot: projectRoot || null,
      lastOpenedAt: Date.now(),
    },
    ...filtered,
  ].slice(0, MAX_RECENT_SPRITES);

  await writeStore(app, { ...state, recentSprites: updated });
}

async function recordProjectFolder(app, folderPath) {
  if (!folderPath) return;
  const state = await readStore(app);
  const filtered = state.projectFolders.filter((item) => item.path !== folderPath);
  const updated = [
    {
      path: folderPath,
      name: path.basename(folderPath),
      lastOpenedAt: Date.now(),
    },
    ...filtered,
  ].slice(0, MAX_PROJECT_FOLDERS);

  await writeStore(app, { ...state, projectFolders: updated });
}

async function removeRecentEntry(app, targetPath, kind) {
  const state = await readStore(app);
  if (kind === 'folder') {
    state.projectFolders = state.projectFolders.filter((f) => f.path !== targetPath);
  } else {
    state.recentSprites = state.recentSprites.filter((s) => s.path !== targetPath);
  }
  await writeStore(app, state);
}

function collectFolderPreviewSprites(folderNode, limit = 4) {
  const collected = [];
  const walk = (node) => {
    if (!node || collected.length >= limit) return;
    for (const sprite of node.sprites || []) {
      if (sprite.pixels && sprite.gridSize) {
        collected.push(sprite);
        if (collected.length >= limit) return;
      }
    }
    for (const child of node.folders || []) {
      walk(child);
      if (collected.length >= limit) return;
    }
  };
  walk(folderNode);
  return collected;
}

async function loadHomeState(app) {
  const state = await readStore(app);

  // Hydrate recent sprites from disk so visual previews are always current
  const hydratedSprites = [];
  const validSpriteEntries = [];

  for (const entry of state.recentSprites) {
    try {
      const [raw, stat] = await Promise.all([
        fs.readFile(entry.path, 'utf8'),
        fs.stat(entry.path),
      ]);
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.pixels) || typeof data.gridSize !== 'number') {
        continue;
      }
      validSpriteEntries.push(entry);
      hydratedSprites.push({
        type: 'sprite',
        path: entry.path,
        name: path.basename(entry.path),
        folderName: path.basename(path.dirname(entry.path)),
        projectRoot: entry.projectRoot || null,
        lastOpenedAt: entry.lastOpenedAt || stat.mtimeMs,
        mtimeMs: stat.mtimeMs,
        gridSize: data.gridSize,
        paletteId: data.paletteId || null,
        pixels: data.pixels,
      });
    } catch {
      // Skip deleted/moved files
    }
  }

  // Hydrate tracked project folders with live tree scans
  const hydratedFolders = [];
  const validFolderEntries = [];

  for (const folderEntry of state.projectFolders) {
    try {
      const stat = await fs.stat(folderEntry.path);
      if (!stat.isDirectory()) continue;
      const tree = await scanProjectTree(folderEntry.path);
      validFolderEntries.push(folderEntry);
      hydratedFolders.push({
        type: 'folder',
        path: folderEntry.path,
        name: tree.name,
        lastOpenedAt: folderEntry.lastOpenedAt || stat.mtimeMs,
        previewSprites: collectFolderPreviewSprites(tree, 4),
        tree,
      });
    } catch {
      // Skip deleted/moved folders
    }
  }

  // Prune stale entries if any disappeared from disk
  if (
    validSpriteEntries.length !== state.recentSprites.length ||
    validFolderEntries.length !== state.projectFolders.length
  ) {
    await writeStore(app, {
      recentSprites: validSpriteEntries,
      projectFolders: validFolderEntries,
    });
  }

  return {
    recentSprites: hydratedSprites,
    projectFolders: hydratedFolders,
  };
}

module.exports = {
  recordRecentSprite,
  recordProjectFolder,
  removeRecentEntry,
  loadHomeState,
};
