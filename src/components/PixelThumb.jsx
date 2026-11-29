import React, { useEffect, useRef } from 'react';

export default function PixelThumb({ pixels, gridSize, size = 28, className = '' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);

    const check = Math.max(4, Math.floor(size / 4));
    for (let y = 0; y < Math.ceil(size / check); y++) {
      for (let x = 0; x < Math.ceil(size / check); x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#1b1f28' : '#232834';
        ctx.fillRect(x * check, y * check, check, check);
      }
    }

    if (!pixels || !gridSize) return;
    const scale = size / gridSize;
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const color = pixels[y * gridSize + x];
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
  }, [gridSize, pixels, size]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ width: `${size}px`, height: `${size}px`, imageRendering: 'pixelated' }}
    />
  );
}
