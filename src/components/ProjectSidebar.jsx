import React, { useEffect, useRef, useState } from 'react';

function SpriteThumbnail({ sprite }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const size = 28;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);

    // Subtle checkerboard
    const check = 7;
    for (let y = 0; y < size / check; y++) {
      for (let x = 0; x < size / check; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#1b1f28' : '#232834';
        ctx.fillRect(x * check, y * check, check, check);
      }
    }

    if (!sprite.pixels || !sprite.gridSize) return;
    const scale = size / sprite.gridSize;
    for (let y = 0; y < sprite.gridSize; y++) {
      for (let x = 0; x < sprite.gridSize; x++) {
        const color = sprite.pixels[y * sprite.gridSize + x];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(
          Math.floor(x * scale),
          Math.floor(y * scale),
          Math.ceil(scale),
          Math.ceil(scale)
        );
      }
    }
  }, [sprite]);

  return <canvas ref={canvasRef} className="sprite-thumb" />;
}

function FolderNodeItem({
  node,
  depth,
  selectedFolderPath,
  onSelectFolder,
  expandedPaths,
  toggleExpand,
}) {
  const isSelected = node.path === selectedFolderPath;
  const isExpanded = expandedPaths.has(node.path);
  const hasChildren = (node.folders || []).length > 0;
  const eff = node.effectiveSettings || {};

  return (
    <div className="tree-branch">
      <div
        className={`tree-row ${isSelected ? 'selected' : ''}`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={() => onSelectFolder(node.path)}
      >
        <button
          className={`tree-chevron ${hasChildren ? '' : 'empty'}`}
          onClick={(e) => {
            e.stopPropagation();
            if (hasChildren) toggleExpand(node.path);
          }}
          tabIndex={-1}
          title={hasChildren ? (isExpanded ? 'Collapse' : 'Expand') : ''}
        >
          {hasChildren ? (isExpanded ? '▾' : '▸') : '•'}
        </button>
        <span className="folder-icon">{isSelected ? '📂' : '📁'}</span>
        <span className="folder-name" title={node.relativePath || node.name}>
          {node.name}
        </span>
        <span className="folder-meta-pill" title="Effective grid size">
          {eff.gridSize}px
        </span>
        {eff.tileMode && (
          <span className="folder-tile-pill" title="Seamless tile preview enabled">
            TILE
          </span>
        )}
      </div>

      {isExpanded &&
        (node.folders || []).map((child) => (
          <FolderNodeItem
            key={child.path}
            node={child}
            depth={depth + 1}
            selectedFolderPath={selectedFolderPath}
            onSelectFolder={onSelectFolder}
            expandedPaths={expandedPaths}
            toggleExpand={toggleExpand}
          />
        ))}
    </div>
  );
}

export default function ProjectSidebar({
  isElectron,
  projectTree,
  selectedFolder,
  activeFilePath,
  onOpenFolder,
  onCreateDemoProject,
  onRefreshFolder,
  onSelectFolder,
  onSelectSprite,
  onCreateSubfolder,
  onCreateSprite,
}) {
  const [expandedPaths, setExpandedPaths] = useState(() => new Set());
  const [creatingType, setCreatingType] = useState(null); // 'folder' | 'sprite' | null
  const [newName, setNewName] = useState('');

  // Auto-expand root and any newly discovered parent folders when a tree loads
  useEffect(() => {
    if (!projectTree) return;
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      next.add(projectTree.path);
      for (const child of projectTree.folders || []) {
        next.add(child.path);
      }
      return next;
    });
  }, [projectTree]);

  const toggleExpand = (folderPath) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  const handleSubmitCreate = async (e) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || !selectedFolder) return;

    if (creatingType === 'folder') {
      await onCreateSubfolder(selectedFolder.path, trimmed);
      setExpandedPaths((prev) => new Set(prev).add(selectedFolder.path));
    } else if (creatingType === 'sprite') {
      await onCreateSprite(selectedFolder, trimmed);
    }

    setNewName('');
    setCreatingType(null);
  };

  return (
    <aside className="project-sidebar">
      <div className="sidebar-header">
        <span className="panel-title">Project Bible</span>
        {projectTree && (
          <div className="sidebar-header-actions">
            <button className="icon-btn" onClick={onRefreshFolder} title="Rescan folders on disk">
              ↻
            </button>
            <button className="icon-btn" onClick={onOpenFolder} title="Switch project folder">
              📂
            </button>
          </div>
        )}
      </div>

      {!projectTree ? (
        <div className="empty-project-card">
          <div className="empty-project-title">Folder-Based Art Bible</div>
          <p className="empty-project-copy">
            Open a folder on your computer to organize sprites with cascading palettes, grid sizes,
            and AI context descriptions.
          </p>
          <button className="btn primary full-width" onClick={onOpenFolder} disabled={!isElectron}>
            Open Project Folder...
          </button>
          <button className="btn full-width" onClick={onCreateDemoProject} disabled={!isElectron}>
            ✨ Create "Hero Knight" Demo
          </button>
          {!isElectron && (
            <p className="empty-project-note">
              Folder scanning requires running in Desktop mode (`npm run dev`).
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="tree-actions-bar">
            <button
              className="btn compact"
              onClick={() => {
                setCreatingType('folder');
                setNewName('');
              }}
              title="Create subfolder inside selected folder"
            >
              + Folder
            </button>
            <button
              className="btn compact primary"
              onClick={() => {
                setCreatingType('sprite');
                setNewName('');
              }}
              title="Create new sprite inheriting this folder's Art Bible settings"
            >
              + Sprite
            </button>
          </div>

          {creatingType && (
            <form className="inline-create-form" onSubmit={handleSubmitCreate}>
              <input
                type="text"
                autoFocus
                placeholder={creatingType === 'folder' ? 'Subfolder name...' : 'sprite_name...'}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button type="submit" className="btn compact primary">
                Add
              </button>
              <button
                type="button"
                className="btn compact"
                onClick={() => {
                  setCreatingType(null);
                  setNewName('');
                }}
              >
                ✕
              </button>
            </form>
          )}

          <div className="tree-scroll">
            <FolderNodeItem
              node={projectTree}
              depth={0}
              selectedFolderPath={selectedFolder?.path}
              onSelectFolder={onSelectFolder}
              expandedPaths={expandedPaths}
              toggleExpand={toggleExpand}
            />
          </div>

          {selectedFolder && (
            <div className="folder-sprites-pane">
              <div className="panel-header-row">
                <span className="panel-title">
                  Sprites in {selectedFolder.name} ({selectedFolder.sprites.length})
                </span>
              </div>
              <div className="sprite-list">
                {selectedFolder.sprites.length === 0 ? (
                  <div className="empty-sprites-hint">
                    No sprites yet. Click <strong>+ Sprite</strong> to create a{' '}
                    {selectedFolder.effectiveSettings.gridSize}×
                    {selectedFolder.effectiveSettings.gridSize} asset.
                  </div>
                ) : (
                  selectedFolder.sprites.map((sprite) => (
                    <button
                      key={sprite.path}
                      className={`sprite-item ${activeFilePath === sprite.path ? 'active' : ''}`}
                      onClick={() => onSelectSprite(sprite)}
                      title={sprite.relativePath}
                    >
                      <SpriteThumbnail sprite={sprite} />
                      <div className="sprite-item-info">
                        <span className="sprite-item-name">
                          {sprite.name.replace(/\.pxl\.json$/i, '')}
                        </span>
                        <span className="sprite-item-meta">
                          {sprite.gridSize ? `${sprite.gridSize}×${sprite.gridSize}` : 'pxl'}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
