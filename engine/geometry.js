/** Small 2D helpers shared by surfaces, components and effects. */

export function distanceToSegment(x, y, a, b) {
  const p = projectOnSegment(x, y, a, b);
  return Math.hypot(x - p.x, y - p.y);
}

function projectOnSegment(x, y, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lenSq));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

export function distanceToPath(x, y, path) {
  let min = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    min = Math.min(min, distanceToSegment(x, y, path[i], path[i + 1]));
  }
  return min;
}

export function pathLength(path) {
  let total = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    total += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
  }
  return total;
}

/** Point at a given distance from the start of the path. */
export function pointAt(path, distance) {
  let left = distance;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i], path[i + 1]];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len && len > 0) {
      return { x: a.x + ((b.x - a.x) * left) / len, y: a.y + ((b.y - a.y) * left) / len };
    }
    left -= len;
  }
  return path[path.length - 1];
}

/** Distance along the path of the point of the path closest to (x, y). */
export function positionOnPath(path, x, y) {
  let best = Infinity;
  let position = 0;
  let walked = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const p = projectOnSegment(x, y, path[i], path[i + 1]);
    const dist = Math.hypot(x - p.x, y - p.y);
    if (dist < best - 1e-9) {
      best = dist;
      position = walked + Math.hypot(p.x - path[i].x, p.y - path[i].y);
    }
    walked += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
  }
  return position;
}

/** Part of the path between two distances. */
export function slicePath(path, from, to) {
  const result = [pointAt(path, from)];
  let walked = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    walked += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
    if (walked > from && walked < to) result.push(path[i + 1]);
  }
  result.push(pointAt(path, to));
  return result;
}

/** Right-angle route between two points: `bend` 'h' leaves horizontally, 'v' vertically. */
export function routeWire(a, b, bend) {
  if (a.x === b.x || a.y === b.y) return [a, b];
  return [a, bend === 'v' ? { x: a.x, y: b.y } : { x: b.x, y: a.y }, b];
}
