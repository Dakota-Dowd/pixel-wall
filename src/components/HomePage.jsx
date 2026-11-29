import React, { useEffect, useMemo, useState } from 'react';
import { PALETTES } from '../palettes.js';
import PixelThumb from './PixelThumb.jsx';

function formatRelativeTime(timestamp) {
  if (!timestamp) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

function nodeMatchesQuery(node, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  if (node.name.toLowerCase().includes(q)) return true;
  if ((node.localDescription || '').toLowerCase().includes(q)) return true;
  if ((node.sprites || []).some((s) => s.name.toLowerCase().includes(q))) return true;
  return (node.folders || []).some((child) => nodeMatchesQuery(child, q));
}

function FolderTableRows({
  node,
  rootPath,
  depth,
  query,
  expandedPaths,
  toggleExpand,
  onOpenFolderInEditor,
  onOpenSpriteFromTree,
  onRemoveProjectFolder,
}) {
  if (!nodeMatchesQuery(node, query)) return null;

  const isExpanded = expandedPaths.has(node.path) || Boolean(query);
  const eff = node.effectiveSettings || {};
  const paletteName = PALETTES.find((p) => p.id === eff.paletteId)?.name || eff.paletteId;
  const hasChildren = (node.folders || []).length > 0 || (node.sprites || []).length > 0;
  const q = query.toLowerCase();

  const visibleSprites = (node.sprites || []).filter(
    (s) => !q || s.name.toLowerCase().includes(q) || node.name.toLowerCase().includes(q)
  );

  return (
    <>
      <div
        className={`hf-row hf-folder-row ${node.isRoot ? 'is-root' : ''}`}
        onClick={() => toggleExpand(node.path)}
      >
        <div className="hf-col-name" style={{ paddingLeft: `${12 + depth * 20}px` }}>
          <button
            className={`tree-chevron ${hasChildren ? '' : 'empty'}`}
            onClick={(e) => {
              e.stopPropagation();
              if (hasChildren) toggleExpand(node.path);
            }}
            tabIndex={-1}
          >
            {hasChildren ? (isExpanded ? '▾' : '▸') : '•'}
          </button>
          <span className="hf-icon">{isExpanded ? '📂' : '📁'}</span>
          <span className="hf-name-text">{node.name}</span>
          {node.isRoot && <span className="hf-root-tag">Project</span>}
        </div>

        <div className="hf-col-rules">
          <span className="hf-pill">{eff.gridSize}×{eff.gridSize}</span>
          <span className="hf-pill">{paletteName}</span>
          {eff.tileMode && <span className="hf-pill tile">TILE</span>}
        </div>

        <div className="hf-col-desc" title={node.localDescription || ''}>
          {node.localDescription || <span className="hf-muted">Inherits parent context</span>}
        </div>

        <div className="hf-col-actions" onClick={(e) => e.stopPropagation()}>
          <button
            className="btn compact"
            onClick={() => onOpenFolderInEditor(rootPath, node.path)}
            title="Open this folder in the Studio & Art Bible"
          >
            Open Folder
          </button>
          {node.isRoot && (
            <button
              className="icon-btn"
              onClick={() => onRemoveProjectFolder(node.path)}
              title="Remove project from Homepage list (files on disk are untouched)"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {isExpanded && (
        <>
          {(node.folders || []).map((child) => (
            <FolderTableRows
              key={child.path}
              node={child}
              rootPath={rootPath}
              depth={depth + 1}
              query={query}
              expandedPaths={expandedPaths}
              toggleExpand={toggleExpand}
              onOpenFolderInEditor={onOpenFolderInEditor}
              onOpenSpriteFromTree={onOpenSpriteFromTree}
              onRemoveProjectFolder={onRemoveProjectFolder}
            />
          ))}

          {visibleSprites.map((sprite) => (
            <div
              key={sprite.path}
              className="hf-row hf-file-row"
              onClick={() => onOpenSpriteFromTree(rootPath, sprite)}
            >
              <div className="hf-col-name" style={{ paddingLeft: `${32 + depth * 20}px` }}>
                <PixelThumb
                  pixels={sprite.pixels}
                  gridSize={sprite.gridSize}
                  size={24}
                  className="hf-file-thumb"
                />
                <span className="hf-name-text">{sprite.name}</span>
              </div>

              <div className="hf-col-rules">
                <span className="hf-pill">
                  {sprite.gridSize ? `${sprite.gridSize}×${sprite.gridSize}` : 'Sprite'}
                </span>
                <span className="hf-pill muted">Pixel Art</span>
              </div>

              <div className="hf-col-desc">
                <span className="hf-muted">{formatRelativeTime(sprite.mtimeMs)}</span>
              </div>

              <div className="hf-col-actions" onClick={(e) => e.stopPropagation()}>
                <button
                  className="btn compact primary"
                  onClick={() => onOpenSpriteFromTree(rootPath, sprite)}
                >
                  Edit
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </>
  );
}

export default function HomePage({
  isElectron,
  homeState,
  onNewCanvas,
  onOpenFolderDialog,
  onCreateDemoProject,
  onOpenStandaloneSprite,
  onOpenRecentSprite,
  onOpenFolderInEditor,
  onOpenSpriteFromTree,
  onRemoveHomeItem,
  onRefreshHome,
}) {
  const [query, setQuery] = useState('');
  const [expandedPaths, setExpandedPaths] = useState(() => new Set());

  const { recentSprites = [], projectFolders = [] } = homeState || {};

  // Auto-expand project roots and first-level folders on load
  useEffect(() => {
    if (projectFolders.length === 0) return;
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      for (const pf of projectFolders) {
        next.add(pf.path);
        for (const child of pf.tree?.folders || []) {
          next.add(child.path);
        }
      }
      return next;
    });
  }, [projectFolders]);

  const toggleExpand = (folderPath) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  const expandAll = () => {
    const all = new Set();
    const walk = (node) => {
      if (!node) return;
      all.add(node.path);
      for (const child of node.folders || []) walk(child);
    };
    for (const pf of projectFolders) walk(pf.tree);
    setExpandedPaths(all);
  };

  const collapseAll = () => {
    setExpandedPaths(new Set());
  };

  // Build horizontal visual "Recently Worked On" cards (sprites + folders with art previews)
  const recentVisualItems = useMemo(() => {
    const items = [];
    for (const sprite of recentSprites) {
      items.push(sprite);
    }
    for (const folder of projectFolders) {
      items.push(folder);
    }
    items.sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0));
    return items.slice(0, 12);
  }, [projectFolders, recentSprites]);

  // Standalone sprites that aren't already inside one of the listed project folders
  const standaloneSprites = useMemo(() => {
    const folderRoots = projectFolders.map((f) => f.path.toLowerCase());
    return recentSprites.filter((s) => {
      const lower = s.path.toLowerCase();
      return !folderRoots.some((root) => lower.startsWith(root + '\\') || lower.startsWith(root + '/'));
    });
  }, [projectFolders, recentSprites]);

  return (
    <div className="home-page">
      <div className="home-container">
        {/* Hero / Quick Actions Header */}
        <section className="home-header">
          <div>
            <h1 className="home-title">PixelForge Workspace</h1>
            <p className="home-subtitle">
              Jump back into recent artwork or browse your Art Bible project folders and files.
            </p>
          </div>
          <div className="home-actions">
            <button className="btn primary" onClick={onNewCanvas}>
              + New Blank Canvas
            </button>
            <button className="btn" onClick={onOpenFolderDialog} disabled={!isElectron}>
              Open Folder...
            </button>
            <button className="btn" onClick={onOpenStandaloneSprite} disabled={!isElectron}>
              Open Sprite...
            </button>
            <button className="btn" onClick={onCreateDemoProject} disabled={!isElectron}>
              ✨ Create "Hero Knight" Demo
            </button>
          </div>
        </section>

        {/* Horizontal Visual "Recently Worked On" Strip */}
        <section className="home-section">
          <div className="home-section-header">
            <h2 className="home-section-title">Recently Worked On</h2>
            <span className="home-section-count">
              {recentVisualItems.length > 0
                ? `${recentVisualItems.length} visual preview${recentVisualItems.length === 1 ? '' : 's'}`
                : 'No recent art yet'}
            </span>
          </div>

          {recentVisualItems.length === 0 ? (
            <div className="recent-empty-strip">
              <span>
                Your recently edited sprites and project artwork will appear here horizontally so you
                can see your art at a glance.
              </span>
              <button className="btn compact primary" onClick={onCreateDemoProject} disabled={!isElectron}>
                ✨ Try "Hero Knight" Demo
              </button>
            </div>
          ) : (
            <div className="recent-strip">
              {recentVisualItems.map((item) => {
                const isFolder = item.type === 'folder';
                return (
                  <div
                    key={`${item.type}:${item.path}`}
                    className="recent-card"
                    onClick={() =>
                      isFolder
                        ? onOpenFolderInEditor(item.path, item.path)
                        : onOpenRecentSprite(item)
                    }
                    title={item.path}
                  >
                    <button
                      className="recent-card-remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveHomeItem(item.path, item.type);
                      }}
                      title="Remove from Recently Worked On"
                    >
                      ✕
                    </button>

                    <div className="recent-art-stage">
                      {isFolder ? (
                        item.previewSprites && item.previewSprites.length > 0 ? (
                          <div className="folder-mosaic">
                            {item.previewSprites.slice(0, 4).map((sp) => (
                              <PixelThumb
                                key={sp.path}
                                pixels={sp.pixels}
                                gridSize={sp.gridSize}
                                size={48}
                                className="mosaic-tile"
                              />
                            ))}
                          </div>
                        ) : (
                          <div className="folder-empty-art">📁</div>
                        )
                      ) : (
                        <PixelThumb
                          pixels={item.pixels}
                          gridSize={item.gridSize}
                          size={104}
                          className="recent-art-canvas"
                        />
                      )}
                    </div>

                    <div className="recent-card-meta">
                      <div className="recent-card-name">
                        {isFolder ? item.name : item.name.replace(/\.pxl\.json$/i, '')}
                      </div>
                      <div className="recent-card-sub">
                        <span className="hf-pill">
                          {isFolder ? '📁 Project' : `${item.gridSize}×${item.gridSize}`}
                        </span>
                        <span>{formatRelativeTime(item.lastOpenedAt)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Folders & Files List */}
        <section className="home-section home-files-section">
          <div className="home-section-header">
            <h2 className="home-section-title">Projects — Folders & Files</h2>
            <div className="home-list-controls">
              <input
                type="text"
                className="home-search-input"
                placeholder="Filter folders & files..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {projectFolders.length > 0 && (
                <>
                  <button className="btn compact" onClick={expandAll}>
                    Expand All
                  </button>
                  <button className="btn compact" onClick={collapseAll}>
                    Collapse
                  </button>
                </>
              )}
              <button className="icon-btn" onClick={onRefreshHome} title="Refresh from disk">
                ↻
              </button>
            </div>
          </div>

          <div className="hf-table">
            <div className="hf-table-head">
              <div>Name</div>
              <div>Art Bible / Size</div>
              <div>Description / Modified</div>
              <div style={{ textAlign: 'right' }}>Action</div>
            </div>

            <div className="hf-table-body">
              {projectFolders.length === 0 && standaloneSprites.length === 0 ? (
                <div className="hf-empty-state">
                  <p>No project folders added yet.</p>
                  <div className="hf-empty-actions">
                    <button className="btn primary" onClick={onOpenFolderDialog} disabled={!isElectron}>
                      Open Project Folder...
                    </button>
                    <button className="btn" onClick={onCreateDemoProject} disabled={!isElectron}>
                      ✨ Create "Hero Knight" Demo
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {projectFolders.map((pf) => (
                    <FolderTableRows
                      key={pf.path}
                      node={pf.tree}
                      rootPath={pf.path}
                      depth={0}
                      query={query}
                      expandedPaths={expandedPaths}
                      toggleExpand={toggleExpand}
                      onOpenFolderInEditor={onOpenFolderInEditor}
                      onOpenSpriteFromTree={onOpenSpriteFromTree}
                      onRemoveProjectFolder={(p) => onRemoveHomeItem(p, 'folder')}
                    />
                  ))}

                  {standaloneSprites.length > 0 && (
                    <>
                      <div className="hf-group-divider">Standalone Files</div>
                      {standaloneSprites
                        .filter((s) => !query || s.name.toLowerCase().includes(query.toLowerCase()))
                        .map((sprite) => (
                          <div
                            key={sprite.path}
                            className="hf-row hf-file-row"
                            onClick={() => onOpenRecentSprite(sprite)}
                          >
                            <div className="hf-col-name" style={{ paddingLeft: '14px' }}>
                              <PixelThumb
                                pixels={sprite.pixels}
                                gridSize={sprite.gridSize}
                                size={24}
                                className="hf-file-thumb"
                              />
                              <span className="hf-name-text">{sprite.name}</span>
                            </div>
                            <div className="hf-col-rules">
                              <span className="hf-pill">
                                {sprite.gridSize}×{sprite.gridSize}
                              </span>
                            </div>
                            <div className="hf-col-desc">
                              <span className="hf-muted">{formatRelativeTime(sprite.mtimeMs)}</span>
                            </div>
                            <div className="hf-col-actions" onClick={(e) => e.stopPropagation()}>
                              <button
                                className="btn compact primary"
                                onClick={() => onOpenRecentSprite(sprite)}
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                        ))}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
