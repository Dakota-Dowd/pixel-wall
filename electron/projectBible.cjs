const path = require('node:path');
const fs = require('node:fs/promises');

const BIBLE_FILENAME = '.artbible.json';
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.vscode', '.idea']);

const DEFAULT_ROOT_SETTINGS = {
  gridSize: 16,
  paletteId: 'pico8',
  outlineStyle: '1px dark',
  lightingDirection: 'top-left',
  tileMode: false,
  paletteLock: true,
};

const SETTING_KEYS = [
  'gridSize',
  'paletteId',
  'outlineStyle',
  'lightingDirection',
  'tileMode',
  'paletteLock',
];

function sanitizeName(name) {
  return String(name || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/^\.+/, '');
}

async function readJsonSafe(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function resolveSettings(localBible, parentEffective, folderLabel, isRoot) {
  const localSettings = localBible?.settings || {};
  const effective = {};
  const sources = {};

  for (const key of SETTING_KEYS) {
    const localVal = localSettings[key];
    if (localVal !== undefined && localVal !== null && localVal !== '') {
      effective[key] = localVal;
      sources[key] = 'local';
    } else if (parentEffective && parentEffective[key] !== undefined) {
      effective[key] = parentEffective[key];
      sources[key] = parentEffective._sourceLabels?.[key] || 'parent';
    } else {
      effective[key] = DEFAULT_ROOT_SETTINGS[key];
      sources[key] = isRoot ? 'default' : 'root';
    }
  }

  const nextSourceLabels = {};
  for (const key of SETTING_KEYS) {
    nextSourceLabels[key] =
      sources[key] === 'local' ? folderLabel : sources[key];
  }

  return {
    effective: { ...effective, _sourceLabels: nextSourceLabels },
    sources,
  };
}

async function scanDirectoryRecursive(
  dirPath,
  rootPath,
  parentEffective,
  parentChain,
  isRoot = false
) {
  const folderName = path.basename(dirPath);
  const relativePath = isRoot ? '' : path.relative(rootPath, dirPath).replace(/\\/g, '/');
  const biblePath = path.join(dirPath, BIBLE_FILENAME);
  const rawBible = await readJsonSafe(biblePath);

  const localDescription = typeof rawBible?.description === 'string' ? rawBible.description : '';
  const localSettings = rawBible?.settings && typeof rawBible.settings === 'object' ? rawBible.settings : {};

  const { effective, sources } = resolveSettings(
    rawBible,
    parentEffective,
    folderName,
    isRoot
  );

  const descriptionChain = [
    ...parentChain,
    {
      folderName,
      relativePath: relativePath || '(root)',
      description: localDescription,
    },
  ];

  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const folders = [];
  const sprites = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      const childPath = path.join(dirPath, entry.name);
      const childNode = await scanDirectoryRecursive(
        childPath,
        rootPath,
        effective,
        descriptionChain,
        false
      );
      folders.push(childNode);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pxl.json')) {
      const spritePath = path.join(dirPath, entry.name);
      const [spriteData, stat] = await Promise.all([
        readJsonSafe(spritePath),
        fs.stat(spritePath).catch(() => null),
      ]);
      sprites.push({
        name: entry.name,
        path: spritePath,
        relativePath: path.relative(rootPath, spritePath).replace(/\\/g, '/'),
        gridSize: typeof spriteData?.gridSize === 'number' ? spriteData.gridSize : null,
        paletteId: spriteData?.paletteId || null,
        pixels: Array.isArray(spriteData?.pixels) ? spriteData.pixels : null,
        mtimeMs: stat ? stat.mtimeMs : null,
      });
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));
  sprites.sort((a, b) => a.name.localeCompare(b.name));

  // Strip internal _sourceLabels helper before sending to renderer
  const cleanEffective = {};
  for (const key of SETTING_KEYS) {
    cleanEffective[key] = effective[key];
  }

  return {
    name: folderName,
    path: dirPath,
    relativePath,
    isRoot,
    hasBibleFile: Boolean(rawBible),
    localDescription,
    localSettings,
    effectiveSettings: cleanEffective,
    settingSources: sources,
    descriptionChain,
    folders,
    sprites,
  };
}

async function scanProjectTree(rootPath) {
  return scanDirectoryRecursive(rootPath, rootPath, null, [], true);
}

async function saveFolderBible(folderPath, { description, settings }) {
  const biblePath = path.join(folderPath, BIBLE_FILENAME);
  const cleanSettings = {};
  for (const key of SETTING_KEYS) {
    if (settings && settings[key] !== undefined && settings[key] !== null && settings[key] !== '') {
      cleanSettings[key] = settings[key];
    }
  }

  const payload = {
    version: 1,
    description: typeof description === 'string' ? description : '',
    settings: cleanSettings,
  };

  await fs.writeFile(biblePath, JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

async function createSubfolder(parentPath, rawName) {
  const safeName = sanitizeName(rawName);
  if (!safeName) {
    throw new Error('Folder name cannot be empty.');
  }
  const targetPath = path.join(parentPath, safeName);
  await fs.mkdir(targetPath, { recursive: true });
  return targetPath;
}

async function createSpriteFile(folderPath, rawName, effectiveSettings) {
  let safeName = sanitizeName(rawName);
  if (!safeName) {
    throw new Error('Sprite name cannot be empty.');
  }
  if (!safeName.toLowerCase().endsWith('.pxl.json')) {
    safeName = `${safeName}.pxl.json`;
  }

  const targetPath = path.join(folderPath, safeName);
  try {
    await fs.access(targetPath);
    throw new Error(`"${safeName}" already exists in this folder.`);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const gridSize = Number(effectiveSettings?.gridSize) || 16;
  const paletteId = effectiveSettings?.paletteId || 'pico8';

  const projectData = {
    version: 1,
    gridSize,
    paletteId,
    customColors: [],
    pixels: new Array(gridSize * gridSize).fill(null),
  };

  await fs.writeFile(targetPath, JSON.stringify(projectData, null, 2), 'utf8');
  return {
    filePath: targetPath,
    fileName: safeName,
    data: projectData,
  };
}

async function createDemoProject(parentDir) {
  const rootDir = path.join(parentDir, 'Hero Knight');
  await fs.mkdir(rootDir, { recursive: true });

  await saveFolderBible(rootDir, {
    description:
      'This folder is the pixel art project for my video game Hero Knight: a cozy retro top-down action RPG with crisp silhouettes.',
    settings: {
      gridSize: 16,
      paletteId: 'sweetie16',
      outlineStyle: '1px dark',
      lightingDirection: 'top-left',
      tileMode: false,
      paletteLock: true,
    },
  });

  const tilesDir = path.join(rootDir, 'Tiles');
  await fs.mkdir(tilesDir, { recursive: true });
  await saveFolderBible(tilesDir, {
    description:
      'Seamless ground, grass, stone, and dungeon floor tiles that tile cleanly across the world.',
    settings: {
      gridSize: 16,
      tileMode: true,
    },
  });

  const villainsDir = path.join(rootDir, 'Villains');
  await fs.mkdir(villainsDir, { recursive: true });
  await saveFolderBible(villainsDir, {
    description:
      "Hero Knight's villains and dungeon monsters: sharp silhouettes, shadowy purple and crimson accents.",
    settings: {
      gridSize: 24,
    },
  });

  const bossesDir = path.join(villainsDir, 'Bosses');
  await fs.mkdir(bossesDir, { recursive: true });
  await saveFolderBible(bossesDir, {
    description:
      'Major chapter bosses: imposing armored designs with glowing crimson eyes and heavy top-left rim lighting.',
    settings: {
      gridSize: 32,
    },
  });

  const itemsDir = path.join(rootDir, 'Items');
  await fs.mkdir(itemsDir, { recursive: true });
  await saveFolderBible(itemsDir, {
    description:
      'Collectible inventory icons (potions, keys, swords) designed to read clearly at 16×16 in UI slots.',
    settings: {},
  });

  // Create one starter 16x16 heart/potion sprite in Items so the project feels alive immediately
  const starterPath = path.join(itemsDir, 'ruby_potion.pxl.json');
  try {
    await fs.access(starterPath);
  } catch {
    const size = 16;
    const pixels = new Array(size * size).fill(null);
    const set = (x, y, c) => {
      pixels[y * size + x] = c;
    };
    // Cork & neck
    for (let x = 6; x <= 9; x++) set(x, 2, '#ef7d57');
    for (let x = 6; x <= 9; x++) set(x, 3, '#1a1c2c');
    set(5, 4, '#1a1c2c');
    set(6, 4, '#94b0c2');
    set(9, 4, '#94b0c2');
    set(10, 4, '#1a1c2c');
    set(6, 5, '#1a1c2c');
    set(7, 5, '#f4f4f4');
    set(8, 5, '#94b0c2');
    set(9, 5, '#1a1c2c');
    // Bottle outline & red liquid (Sweetie 16 colors)
    const rows = [
      [5, 10],
      [4, 11],
      [3, 12],
      [3, 12],
      [3, 12],
      [3, 12],
      [4, 11],
      [5, 10],
    ];
    rows.forEach(([x0, x1], idx) => {
      const y = 6 + idx;
      set(x0, y, '#1a1c2c');
      set(x1, y, '#1a1c2c');
      for (let x = x0 + 1; x < x1; x++) {
        if (y === 6) set(x, y, '#94b0c2');
        else if (y === 7) set(x, y, x < 7 ? '#f4f4f4' : '#ef7d57');
        else if (y >= 12) set(x, y, '#5d275d');
        else set(x, y, x <= 6 ? '#ef7d57' : '#b13e53');
      }
    });
    for (let x = 5; x <= 10; x++) set(x, 14, '#1a1c2c');

    await fs.writeFile(
      starterPath,
      JSON.stringify(
        {
          version: 1,
          gridSize: 16,
          paletteId: 'sweetie16',
          customColors: [],
          pixels,
        },
        null,
        2
      ),
      'utf8'
    );
  }

  return rootDir;
}

module.exports = {
  BIBLE_FILENAME,
  DEFAULT_ROOT_SETTINGS,
  SETTING_KEYS,
  scanProjectTree,
  saveFolderBible,
  createSubfolder,
  createSpriteFile,
  createDemoProject,
};
