export const OUTLINE_OPTIONS = ['1px dark', '1px tinted', '2px bold', 'no outline'];
export const LIGHTING_OPTIONS = ['top-left', 'top-center', 'top-right', 'flat / ambient'];

export function findFolderByPath(node, targetPath) {
  if (!node || !targetPath) return null;
  if (node.path === targetPath) return node;
  for (const child of node.folders || []) {
    const found = findFolderByPath(child, targetPath);
    if (found) return found;
  }
  return null;
}

export function findParentFolderForSprite(node, spritePath) {
  if (!node || !spritePath) return null;
  if ((node.sprites || []).some((s) => s.path === spritePath)) {
    return node;
  }
  for (const child of node.folders || []) {
    const found = findParentFolderForSprite(child, spritePath);
    if (found) return found;
  }
  return null;
}

export function compileAiContext(folderNode, palettes, activeSpriteName = null) {
  if (!folderNode) return '';

  const eff = folderNode.effectiveSettings || {};
  const palette = palettes.find((p) => p.id === eff.paletteId) || palettes[0];
  const chain = folderNode.descriptionChain || [];
  const siblings = (folderNode.sprites || []).filter((s) => s.name !== activeSpriteName);

  const lines = [];
  lines.push('=== PROJECT ART BIBLE CONTEXT ===');
  lines.push(`Target Folder: ${folderNode.relativePath || folderNode.name}`);
  if (activeSpriteName) {
    lines.push(`Active Asset: ${activeSpriteName}`);
  }
  lines.push('');
  lines.push('--- Narrative & Style Hierarchy ---');

  let hasDescriptions = false;
  for (const step of chain) {
    if (step.description && step.description.trim()) {
      hasDescriptions = true;
      lines.push(`[${step.folderName}]: ${step.description.trim()}`);
    } else {
      lines.push(`[${step.folderName}]: (no description yet)`);
    }
  }
  if (!hasDescriptions) {
    lines.push('(Add folder descriptions to guide AI generation style and lore.)');
  }

  lines.push('');
  lines.push('--- Strict Technical Constraints ---');
  lines.push(`- Canvas Grid: ${eff.gridSize}×${eff.gridSize} native pixels`);
  lines.push(
    `- Palette: ${palette.name} (${eff.paletteLock ? 'STRICTLY LOCKED' : 'preferred'})`
  );
  lines.push(`- Allowed Hex Colors: ${palette.colors.join(', ')}`);
  lines.push(`- Outline Style: ${eff.outlineStyle}`);
  lines.push(`- Light Source: ${eff.lightingDirection}`);
  lines.push(`- Seamless Tile Mode: ${eff.tileMode ? 'YES (must tile on all 4 edges)' : 'No'}`);

  lines.push('');
  lines.push(`--- Existing Assets in "${folderNode.name}" ---`);
  if (siblings.length === 0) {
    lines.push('- (none yet)');
  } else {
    for (const s of siblings) {
      lines.push(`- ${s.name}${s.gridSize ? ` (${s.gridSize}×${s.gridSize})` : ''}`);
    }
  }

  return lines.join('\n');
}
