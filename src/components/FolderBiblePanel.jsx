import React, { useEffect, useMemo, useState } from 'react';
import { GRID_SIZES, PALETTES } from '../palettes.js';
import { compileAiContext, LIGHTING_OPTIONS, OUTLINE_OPTIONS } from '../utils/bibleContext.js';

function InheritanceBadge({ source, isRoot }) {
  if (source === 'local') {
    return <span className="inherit-badge local">Overridden here</span>;
  }
  if (isRoot || source === 'default') {
    return <span className="inherit-badge default">Default</span>;
  }
  return <span className="inherit-badge inherited">From {source}</span>;
}

export default function FolderBiblePanel({
  folderNode,
  activeFileName,
  onSaveFolderBible,
  onApplyRulesToCanvas,
  onCopySuccess,
}) {
  const [description, setDescription] = useState('');
  const [localSettings, setLocalSettings] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!folderNode) return;
    setDescription(folderNode.localDescription || '');
    setLocalSettings({ ...(folderNode.localSettings || {}) });
  }, [folderNode]);

  const compiledContext = useMemo(
    () => compileAiContext(folderNode, PALETTES, activeFileName),
    [activeFileName, folderNode]
  );

  if (!folderNode) {
    return (
      <div className="bible-empty">
        <div className="panel-title">Folder Art Bible</div>
        <p className="bible-muted">
          Open a project folder in the left sidebar to configure cascading art rules and AI folder
          descriptions.
        </p>
      </div>
    );
  }

  const eff = folderNode.effectiveSettings || {};
  const sources = folderNode.settingSources || {};
  const isRoot = folderNode.isRoot;

  const hasUnsavedBibleChanges =
    description !== (folderNode.localDescription || '') ||
    JSON.stringify(localSettings) !== JSON.stringify(folderNode.localSettings || {});

  const updateSetting = (key, rawValue) => {
    setLocalSettings((prev) => {
      const next = { ...prev };
      if (rawValue === '__INHERIT__') {
        delete next[key];
      } else {
        next[key] = rawValue;
      }
      return next;
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveFolderBible(folderNode.path, {
        description,
        settings: localSettings,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyContext = async () => {
    try {
      await navigator.clipboard.writeText(compiledContext);
      onCopySuccess('Copied compiled AI context to clipboard');
    } catch {
      onCopySuccess('Could not copy automatically — select text below');
    }
  };

  return (
    <div className="bible-panel">
      <div className="bible-breadcrumb">
        <span className="panel-title">Folder Art Bible</span>
        <div className="bible-path-pill" title={folderNode.path}>
          {folderNode.isRoot ? `${folderNode.name} (root)` : folderNode.relativePath}
        </div>
      </div>

      {/* Folder Description */}
      <section className="bible-section">
        <label className="bible-label" htmlFor="folder-description">
          Folder Description (AI & Team Context)
        </label>
        <textarea
          id="folder-description"
          className="bible-textarea"
          rows={4}
          placeholder={
            isRoot
              ? 'Describe the overall game/project style (e.g., "Pixel art for Hero Knight, cozy fantasy RPG...")'
              : `Describe what belongs in "${folderNode.name}" (e.g., "Hero Knight's villains: dark purple silhouettes...")`
          }
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </section>

      {/* Cascading Settings */}
      <section className="bible-section">
        <div className="panel-title">Rules & Overrides</div>

        <div className="bible-rule-row">
          <div className="bible-rule-header">
            <span>Grid Size</span>
            <InheritanceBadge
              source={localSettings.gridSize !== undefined ? 'local' : sources.gridSize}
              isRoot={isRoot}
            />
          </div>
          <select
            value={localSettings.gridSize !== undefined ? String(localSettings.gridSize) : '__INHERIT__'}
            onChange={(e) =>
              updateSetting(
                'gridSize',
                e.target.value === '__INHERIT__' ? '__INHERIT__' : Number(e.target.value)
              )
            }
          >
            {!isRoot && (
              <option value="__INHERIT__">Inherit ({eff.gridSize}×{eff.gridSize})</option>
            )}
            {GRID_SIZES.map((s) => (
              <option key={s} value={String(s)}>
                {s}×{s}
              </option>
            ))}
          </select>
        </div>

        <div className="bible-rule-row">
          <div className="bible-rule-header">
            <span>Palette</span>
            <InheritanceBadge
              source={localSettings.paletteId !== undefined ? 'local' : sources.paletteId}
              isRoot={isRoot}
            />
          </div>
          <select
            value={localSettings.paletteId !== undefined ? localSettings.paletteId : '__INHERIT__'}
            onChange={(e) => updateSetting('paletteId', e.target.value)}
          >
            {!isRoot && (
              <option value="__INHERIT__">
                Inherit ({PALETTES.find((p) => p.id === eff.paletteId)?.name || eff.paletteId})
              </option>
            )}
            {PALETTES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="bible-rule-row">
          <div className="bible-rule-header">
            <span>Outline</span>
            <InheritanceBadge
              source={localSettings.outlineStyle !== undefined ? 'local' : sources.outlineStyle}
              isRoot={isRoot}
            />
          </div>
          <select
            value={localSettings.outlineStyle !== undefined ? localSettings.outlineStyle : '__INHERIT__'}
            onChange={(e) => updateSetting('outlineStyle', e.target.value)}
          >
            {!isRoot && (
              <option value="__INHERIT__">Inherit ({eff.outlineStyle})</option>
            )}
            {OUTLINE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="bible-rule-row">
          <div className="bible-rule-header">
            <span>Lighting</span>
            <InheritanceBadge
              source={
                localSettings.lightingDirection !== undefined ? 'local' : sources.lightingDirection
              }
              isRoot={isRoot}
            />
          </div>
          <select
            value={
              localSettings.lightingDirection !== undefined
                ? localSettings.lightingDirection
                : '__INHERIT__'
            }
            onChange={(e) => updateSetting('lightingDirection', e.target.value)}
          >
            {!isRoot && (
              <option value="__INHERIT__">Inherit ({eff.lightingDirection})</option>
            )}
            {LIGHTING_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="bible-rule-row">
          <div className="bible-rule-header">
            <span>Seamless Tile Preview</span>
            <InheritanceBadge
              source={localSettings.tileMode !== undefined ? 'local' : sources.tileMode}
              isRoot={isRoot}
            />
          </div>
          <select
            value={
              localSettings.tileMode !== undefined
                ? String(localSettings.tileMode)
                : '__INHERIT__'
            }
            onChange={(e) =>
              updateSetting(
                'tileMode',
                e.target.value === '__INHERIT__' ? '__INHERIT__' : e.target.value === 'true'
              )
            }
          >
            {!isRoot && (
              <option value="__INHERIT__">Inherit ({eff.tileMode ? 'On' : 'Off'})</option>
            )}
            <option value="true">On (3×3 Tile Preview)</option>
            <option value="false">Off</option>
          </select>
        </div>

        <div className="bible-rule-row">
          <div className="bible-rule-header">
            <span>Palette Lock</span>
            <InheritanceBadge
              source={localSettings.paletteLock !== undefined ? 'local' : sources.paletteLock}
              isRoot={isRoot}
            />
          </div>
          <select
            value={
              localSettings.paletteLock !== undefined
                ? String(localSettings.paletteLock)
                : '__INHERIT__'
            }
            onChange={(e) =>
              updateSetting(
                'paletteLock',
                e.target.value === '__INHERIT__' ? '__INHERIT__' : e.target.value === 'true'
              )
            }
          >
            {!isRoot && (
              <option value="__INHERIT__">Inherit ({eff.paletteLock ? 'Locked' : 'Unlocked'})</option>
            )}
            <option value="true">Locked to Palette</option>
            <option value="false">Allow Custom Colors</option>
          </select>
        </div>

        <div className="bible-actions">
          <button
            className="btn primary full-width"
            onClick={handleSave}
            disabled={isSaving || !hasUnsavedBibleChanges}
          >
            {isSaving
              ? 'Saving .artbible.json...'
              : hasUnsavedBibleChanges
              ? 'Save Folder Bible'
              : 'Saved (.artbible.json)'}
          </button>
          <button
            className="btn full-width"
            onClick={() => onApplyRulesToCanvas(eff)}
            title="Switch active canvas palette/preview settings to match this folder"
          >
            Apply Palette & Mode to Canvas
          </button>
        </div>
      </section>

      {/* Compiled AI Context */}
      <section className="bible-section">
        <div className="panel-header-row">
          <span className="panel-title">Compiled AI Context</span>
          <button className="btn compact" onClick={handleCopyContext}>
            Copy
          </button>
        </div>
        <pre className="ai-context-box">{compiledContext}</pre>
      </section>
    </div>
  );
}
