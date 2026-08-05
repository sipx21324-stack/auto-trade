const SNAP_PX = 18;

/**
 * Snap floating window origin to host edges (and optional midlines) when close.
 */
export function snapFloatPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  hostWidth: number,
  hostHeight: number,
  threshold = SNAP_PX,
): { x: number; y: number } {
  let nx = Math.max(0, x);
  let ny = Math.max(0, y);

  if (nx < threshold) nx = 0;
  if (ny < threshold) ny = 0;

  const rightGap = hostWidth - (nx + width);
  if (rightGap >= 0 && rightGap < threshold) {
    nx = Math.max(0, hostWidth - width);
  }

  const bottomGap = hostHeight - (ny + height);
  if (bottomGap >= 0 && bottomGap < threshold) {
    ny = Math.max(0, hostHeight - height);
  }

  // Soft center snap (horizontal / vertical)
  const midX = (hostWidth - width) / 2;
  const midY = (hostHeight - height) / 2;
  if (Math.abs(nx - midX) < threshold * 0.75) nx = Math.max(0, midX);
  if (Math.abs(ny - midY) < threshold * 0.75) ny = Math.max(0, midY);

  return { x: nx, y: ny };
}
