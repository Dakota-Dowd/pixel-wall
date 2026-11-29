/**
 * Integer Bresenham line between (x0, y0) and (x1, y1).
 * Ensures fast mouse drags never leave gaps on the pixel grid.
 */
export function bresenhamLine(x0, y0, x1, y1) {
  const points = [];
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    points.push([cx, cy]);
    if (cx === x1 && cy === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }

  return points;
}

/**
 * Pixel-snapped rectangle outline between two corner coordinates.
 */
export function rectOutline(x0, y0, x1, y1) {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const points = [];

  for (let x = minX; x <= maxX; x++) {
    points.push([x, minY]);
    if (maxY !== minY) {
      points.push([x, maxY]);
    }
  }
  for (let y = minY + 1; y < maxY; y++) {
    points.push([minX, y]);
    if (maxX !== minX) {
      points.push([maxX, y]);
    }
  }
  return points;
}

/**
 * Expands points across X and/or Y symmetry axes and deduplicates them.
 */
export function applySymmetry(points, width, height, mirrorX, mirrorY) {
  const seen = new Set();
  const result = [];

  const pushIfValid = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const key = y * width + x;
    if (!seen.has(key)) {
      seen.add(key);
      result.push([x, y]);
    }
  };

  for (const [x, y] of points) {
    pushIfValid(x, y);
    if (mirrorX) {
      pushIfValid(width - 1 - x, y);
    }
    if (mirrorY) {
      pushIfValid(x, height - 1 - y);
    }
    if (mirrorX && mirrorY) {
      pushIfValid(width - 1 - x, height - 1 - y);
    }
  }

  return result;
}

/**
 * Iterative flood fill (paint bucket) returning a new pixel array, or null if no-op.
 */
export function floodFill(pixels, width, height, startX, startY, fillColor) {
  if (startX < 0 || startX >= width || startY < 0 || startY >= height) {
    return null;
  }

  const startIdx = startY * width + startX;
  const targetColor = pixels[startIdx];
  if (targetColor === fillColor) {
    return null;
  }

  const next = pixels.slice();
  const stack = [[startX, startY]];
  const visited = new Uint8Array(width * height);

  while (stack.length > 0) {
    const [x, y] = stack.pop();
    const idx = y * width + x;
    if (visited[idx]) continue;
    visited[idx] = 1;

    if (next[idx] !== targetColor) continue;
    next[idx] = fillColor;

    if (x > 0) stack.push([x - 1, y]);
    if (x < width - 1) stack.push([x + 1, y]);
    if (y > 0) stack.push([x, y - 1]);
    if (y < height - 1) stack.push([x, y + 1]);
  }

  return next;
}

/**
 * Renders the flat pixel matrix onto an offscreen canvas at integer scale
 * with nearest-neighbor crispness and returns a PNG data URL.
 */
export function exportPixelsToPngDataUrl(pixels, width, height, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = pixels[y * width + x];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }

  return canvas.toDataURL('image/png');
}
