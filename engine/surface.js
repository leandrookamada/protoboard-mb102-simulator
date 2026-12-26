/**
 * Free surfaces, without breadboard: every grid point is an independent node,
 * and legs placed on the same point are connected to each other.
 *
 * They offer the same interface as BreadboardModel (getPin, findNearestPin,
 * wireNodes, draw...), so the simulator and the app work with any of them.
 */

import { positionOnPath, distanceToPath, pathLength, routeWire, slicePath } from './geometry.js';
import { drawPhysical } from './physical.js';
import { drawSymbol } from './symbols.js';

class FreeSurface {
  constructor(kind, bodyScale) {
    this.kind = kind;
    this.pitch = 18;
    this.bodyScale = bodyScale;
    this.sharesPoints = true;
    this.showLabels = true;
    this.pinCache = new Map();
    this.pattern = null;
  }

  static pinId(gx, gy) {
    return `p:${gx}:${gy}`;
  }

  getPin(id) {
    if (!this.pinCache.has(id)) {
      const [, gx, gy] = id.split(':').map(Number);
      this.pinCache.set(id, { id, gx, gy, x: gx * this.pitch, y: gy * this.pitch, type: 'free', group: id });
    }
    return this.pinCache.get(id);
  }

  findNearestPin(x, y, maxDistance = 14) {
    const pin = this.getPin(FreeSurface.pinId(Math.round(x / this.pitch) + 0, Math.round(y / this.pitch) + 0));
    return Math.hypot(pin.x - x, pin.y - y) < maxDistance ? pin : null;
  }

  getGroupPins(group) {
    return new Set([group]);
  }

  wireNodes(wire) {
    return wire.pins.map(p => p.pinId);
  }

  wireFlows(wire) {
    return [{ path: wire.getPaths(this)[0], current: wire.segments[0]?.current ?? 0 }];
  }

  /** Point whose node is measured when a probe is placed on `pinId`. */
  probePoint(pinId) {
    return pinId;
  }

  /** Points where something is plugged: [{ pin, count }], count = number of branches meeting there. */
  getJunctions(components) {
    const counts = new Map();
    for (const c of components) {
      for (const p of c.pins) counts.set(p.pinId, (counts.get(p.pinId) ?? 0) + 1);
    }
    return [...counts].map(([id, count]) => ({ pin: this.getPin(id), count }));
  }

  /** Repeats a tile of one grid cell over the visible area. */
  fillPattern(ctx, rect, background, drawTile) {
    ctx.fillStyle = background;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    if (!this.pattern) {
      const quality = 4;
      const tile = document.createElement('canvas');
      tile.width = tile.height = this.pitch * quality;
      const t = tile.getContext('2d');
      t.scale(quality, quality);
      drawTile(t, this.pitch);
      this.pattern = ctx.createPattern(tile, 'repeat');
      this.pattern.setTransform(new DOMMatrix().scale(1 / quality));
    }
    ctx.fillStyle = this.pattern;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }

  drawHighlight(ctx, pin) {
    ctx.save();
    ctx.strokeStyle = '#06b6d4';
    ctx.fillStyle = 'rgba(6, 182, 212, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  getTooltip() {
    return null;
  }
}

/** Workbench: real parts joined directly by their legs. */
export class BenchSurface extends FreeSurface {
  constructor() {
    super('bench', 1.5);
  }

  /** Parts in parallel share both points: bend their legs so that all of them stay visible. */
  prepare(components) {
    const byEnds = new Map();
    for (const c of components) {
      if (c.type === 'wire' || c.pins.length !== 2) continue;
      const key = c.pins.map(p => p.pinId).sort().join('|');
      if (!byEnds.has(key)) byEnds.set(key, []);
      byEnds.get(key).push(c);
    }
    for (const group of byEnds.values()) {
      const flipped = c => c.pins[0].pinId > c.pins[1].pinId;
      group.forEach((c, i) => {
        const side = i % 2 ? 1 : -1;
        const offset = group.length === 1 ? 0 : side * (Math.floor(i / 2) + 0.5) * 60;
        c.bow = flipped(c) ? -offset : offset;
      });
    }
  }

  drawBackground(ctx, rect) {
    this.fillPattern(ctx, rect, '#14323a', (t, size) => {
      t.fillStyle = 'rgba(148, 197, 205, 0.28)';
      for (const [x, y] of [[0, 0], [size, 0], [0, size], [size, size]]) {
        t.beginPath();
        t.arc(x, y, 1.1, 0, Math.PI * 2);
        t.fill();
      }
    });
  }

  drawComponent(ctx, comp, selected) {
    drawPhysical(ctx, comp, this, selected);
  }

  drawJunctions(ctx, components) {
    for (const { pin, count } of this.getJunctions(components)) {
      if (count < 2) continue;
      // Twisted/soldered joint
      const g = ctx.createRadialGradient(pin.x - 1.5, pin.y - 1.5, 0.5, pin.x, pin.y, 5.5);
      g.addColorStop(0, '#f8fafc');
      g.addColorStop(1, '#64748b');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Schematic diagram on graph paper. Wires run at right angles and connect wherever something touches them. */
export class SchematicSurface extends FreeSurface {
  constructor() {
    super('schematic', 1);
  }

  wirePoints(wire) {
    const [a, b] = wire.pins.map(p => this.getPin(p.pinId));
    return routeWire(a, b, wire.bend);
  }

  touches(wire, pin) {
    return distanceToPath(pin.x, pin.y, this.wirePoints(wire)) < 0.5;
  }

  /** Legs lying on the wire, in order: a T or a leg in the middle of a wire is a connection. */
  wireNodes(wire, legPinIds) {
    const path = this.wirePoints(wire);
    if (path[0].x === path[path.length - 1].x && path[0].y === path[path.length - 1].y) return [wire.pins[0].pinId];
    return [...new Set([...wire.pins.map(p => p.pinId), ...legPinIds])]
      .map(id => this.getPin(id))
      .filter(pin => this.touches(wire, pin))
      .map(pin => ({ id: pin.id, at: positionOnPath(path, pin.x, pin.y) }))
      .sort((a, b) => a.at - b.at)
      .map(n => n.id);
  }

  wireFlows(wire) {
    const [path] = wire.getPaths(this);
    const total = pathLength(path);
    const at = (id) => {
      if (id === wire.pins[0].pinId) return 0;
      if (id === wire.pins[1].pinId) return total;
      const pin = this.getPin(id);
      return positionOnPath(path, pin.x, pin.y);
    };
    return wire.segments.map(s => ({ path: slicePath(path, at(s.from), at(s.to)), current: s.current }));
  }

  probePoint(pinId, components) {
    const pin = this.getPin(pinId);
    if (components.some(c => c.pins.some(p => p.pinId === pinId))) return pinId;
    const wire = components.find(c => c.type === 'wire' && this.touches(c, pin));
    return wire ? wire.pins[0].pinId : pinId;
  }

  getJunctions(components) {
    const wires = components.filter(c => c.type === 'wire');
    return super.getJunctions(components).map(({ pin, count }) => {
      const passing = wires.filter(w => w.pins.every(p => p.pinId !== pin.id) && this.touches(w, pin));
      return { pin, count: count + passing.length * 2 };
    });
  }

  prepare(components) {
    components.forEach(c => { c.bow = 0; });
  }

  drawBackground(ctx, rect) {
    this.fillPattern(ctx, rect, '#fdfdf9', (t, size) => {
      t.strokeStyle = 'rgba(125, 170, 220, 0.38)';
      t.lineWidth = 0.6;
      t.strokeRect(0, 0, size, size);
    });
  }

  drawComponent(ctx, comp, selected) {
    drawSymbol(ctx, comp, this, selected);
  }

  drawJunctions(ctx, components) {
    for (const { pin, count } of this.getJunctions(components)) {
      if (count === 2) continue;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, count === 1 ? 3 : 4, 0, Math.PI * 2);
      if (count === 1) {
        // Loose end
        ctx.fillStyle = '#fdfdf9';
        ctx.fill();
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.fill();
      }
    }
  }
}
