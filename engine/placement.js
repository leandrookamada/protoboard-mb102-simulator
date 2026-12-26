/**
 * Placement rules: where each component leg goes, which holes are taken,
 * and how components move. On the breadboard each hole takes one leg; on the
 * free surfaces (bench and schematic) sharing a point is how parts are connected.
 */

import { distanceToSegment, routeWire } from './geometry.js';

// Default leg positions when a component is inserted, as column offsets from the clicked hole
const LEG_OFFSETS = {
  resistor: [0, 5],
  led: [0, 1],
  ldr: [0, 3],
  buzzer: [0, 3],
  potentiometer: [0, 1, 2],
  transistor_npn: [0, 1, 2]
};

/** Components with bendable legs: each leg can go to any hole. The others keep their shape. */
export const FLEXIBLE_TYPES = new Set(['wire', 'resistor', 'led', 'ldr']);

export function findOccupant(components, pinId, ignore = null) {
  return components.find(c => c !== ignore && c.pins.some(p => p.pinId === pinId)) || null;
}

function areFree(components, pinIds, ignore) {
  return new Set(pinIds).size === pinIds.length
    && pinIds.every(id => !findOccupant(components, id, ignore));
}

/**
 * Holes for a new component clicked at `pin`.
 * @returns {{ pinIds: string[] } | { error: string }}
 */
export function planPlacement(board, components, type, pin) {
  let pinIds;

  if (type === 'button') {
    // The real button only fits across the center trench, legs in rows E and F
    const col = Math.min(pin.col, board.cols - 2);
    pinIds = [`e${col}`, `f${col}`, `e${col + 2}`, `f${col + 2}`];
  } else {
    const offsets = LEG_OFFSETS[type];
    const onRail = pin.type === 'rail';
    if (onRail && !FLEXIBLE_TYPES.has(type)) {
      return { error: 'Este componente não cabe no barramento. Escolha um furo entre as linhas A e J.' };
    }
    if (onRail) {
      const row = pin.rail.startsWith('TOP') ? 'a' : 'j';
      pinIds = [pin.id, `${row}${pin.col}`];
    } else {
      const col = Math.min(pin.col, board.cols - offsets[offsets.length - 1]);
      pinIds = offsets.map(o => `${pin.row}${col + o}`);
    }
  }

  const taken = pinIds.find(id => findOccupant(components, id));
  if (taken) return { error: `O furo ${board.describePin(taken)} já está ocupado.` };
  return { pinIds };
}

/** Moves one leg. Returns false (changing nothing) if the hole is not available. */
export function moveLeg(components, comp, legIndex, pinId) {
  const pinIds = comp.pins.map((p, i) => (i === legIndex ? pinId : p.pinId));
  if (!areFree(components, pinIds, comp)) return false;
  comp.pins[legIndex].pinId = pinId;
  return true;
}

/**
 * Moves the whole component so that it is displaced (dx, dy) from `originPinIds`.
 * Returns false (changing nothing) if it doesn't fit there.
 */
export function moveComponent(board, components, comp, originPinIds, dx, dy) {
  const origin = originPinIds.map(id => board.getPin(id));
  const anchor = board.findNearestPin(origin[0].x + dx, origin[0].y + dy, 16);
  if (!anchor) return false;
  const snapX = anchor.x - origin[0].x;
  const snapY = anchor.y - origin[0].y;

  // Bendable legs tolerate the irregular spacing of rails and trench; rigid bodies don't
  const tolerance = FLEXIBLE_TYPES.has(comp.type) ? 16 : 1;
  const target = origin.map(p => board.findNearestPin(p.x + snapX, p.y + snapY, tolerance));
  if (target.some(p => !p)) return false;

  const pinIds = target.map(p => p.id);
  if (!areFree(components, pinIds, comp)) return false;
  comp.pins.forEach((p, i) => { p.pinId = pinIds[i]; });
  return true;
}

/** Turns the component around, exchanging its ends (e.g. LED anode/cathode). */
export function flipComponent(comp) {
  if (comp.type === 'power_module') return;
  const reversed = comp.pins.map(p => p.pinId).reverse();
  comp.pins.forEach((p, i) => { p.pinId = reversed[i]; });
}

// ----------------------------------------------------
// FREE SURFACES (bench and schematic)
// ----------------------------------------------------

// Leg positions in grid cells, relative to the first leg
const row = length => [[0, 0], [length, 0]];
const FREE_SHAPES = {
  bench: {
    battery: row(8), resistor: row(6), led: row(4), lamp: row(4), buzzer: row(4), ldr: row(4),
    switch: row(4), ammeter: row(6), voltmeter: row(6),
    button: [[0, 0], [0, 2], [4, 0], [4, 2]],
    potentiometer: [[0, 0], [2, 0], [4, 0]],
    transistor_npn: [[0, 0], [2, 0], [4, 0]]
  },
  schematic: {
    ground: [[0, 0]],
    potentiometer: [[0, 0], [2, -2], [4, 0]],
    transistor_npn: [[2, -2], [0, 0], [2, 2]]
  }
};
const DEFAULT_SHAPE = row(4);
const MAGNET_RADIUS = 1.6; // grid cells

const pointId = (gx, gy) => `p:${gx}:${gy}`;

/** Two parts can't be drawn on exactly the same points of a schematic. */
function overlapsAnother(surface, components, pinIds, ignore) {
  if (surface.kind !== 'schematic' || pinIds.length < 2) return false;
  const key = ids => [...ids].sort().join('|');
  return components.some(c => c !== ignore && c.type !== 'wire' && key(c.pins.map(p => p.pinId)) === key(pinIds));
}

const TURNS = [([x, y]) => [x, y], ([x, y]) => [-x, -y], ([x, y]) => [-y, x], ([x, y]) => [y, -x]];

/** How much a part laid between these points would cover the others. */
function crowding(surface, components, points) {
  const [first, ...rest] = points.map(([gx, gy]) => ({ x: gx * surface.pitch, y: gy * surface.pitch }));
  let hits = 0;
  for (const end of rest) {
    for (let t = 0.2; t < 1.01; t += 0.2) { // skips the joined leg itself
      const x = first.x + (end.x - first.x) * t;
      const y = first.y + (end.y - first.y) * t;
      hits += components.filter(c => c.distanceTo(surface, x, y) < surface.pitch / 2).length;
    }
  }
  return hits;
}

/**
 * On an existing leg, connects the first leg to it, pointing to the side with more room.
 * Elsewhere, centers the part on the point.
 */
export function planFreePlacement(surface, components, type, pin) {
  const shape = FREE_SHAPES[surface.kind][type] ?? DEFAULT_SHAPE;
  const occupied = components.some(c => c.pins.some(p => p.pinId === pin.id));
  let candidates;
  if (occupied) {
    const [ox, oy] = shape[0];
    candidates = TURNS.map(turn => shape.map(([x, y]) => turn([x - ox, y - oy])).map(([x, y]) => [pin.gx + x, pin.gy + y]));
  } else {
    const middle = axis => Math.round((Math.min(...shape.map(o => o[axis])) + Math.max(...shape.map(o => o[axis]))) / 2);
    candidates = [shape.map(([x, y]) => [pin.gx + x - middle(0), pin.gy + y - middle(1)])];
  }

  const idsOf = points => points.map(([gx, gy]) => pointId(gx, gy));
  const [best] = candidates
    .filter(points => !overlapsAnother(surface, components, idsOf(points), null))
    .map(points => ({ points, cost: candidates.length > 1 ? crowding(surface, components, points) : 0 }))
    .sort((a, b) => a.cost - b.cost);
  return best ? { pinIds: idsOf(best.points) } : { error: 'Já existe um componente exatamente nesses pontos.' };
}

/** Wire ends plugged to the component's legs: they follow it when it moves. */
export function findFollowers(components, comp) {
  if (comp.type === 'wire') return [];
  const followers = [];
  comp.pins.forEach((p, legIndex) => {
    // A wire shared with another part stays with that part's leg
    const shared = components.some(c => c !== comp && c.type !== 'wire' && c.pins.some(q => q.pinId === p.pinId));
    if (shared) return;
    for (const wire of components) {
      if (wire.type !== 'wire') continue;
      wire.pins.forEach((q, end) => {
        if (q.pinId === p.pinId) followers.push({ wire, end, legIndex, bend: wire.bend });
      });
    }
  });
  return followers;
}

function applyFreePins(surface, components, comp, pinIds, followers) {
  if (new Set(pinIds).size !== pinIds.length || overlapsAnother(surface, components, pinIds, comp)) return false;
  comp.pins.forEach((p, i) => { p.pinId = pinIds[i]; });
  followers.forEach(({ wire, end, legIndex }) => { wire.pins[end].pinId = pinIds[legIndex]; });
  if (surface.kind === 'schematic') {
    // Keep the drawn corner, where other wires may be joined, unless it would cross a symbol
    followers.forEach(({ wire, bend }) => {
      const other = bend === 'h' ? 'v' : 'h';
      const crosses = side => crossedBodies(surface, components, wire.pins[0].pinId, wire.pins[1].pinId, side);
      wire.bend = crosses(other) < crosses(bend) ? other : bend;
    });
  }
  return true;
}

/** Moves by (dx, dy) from the original points; close to another part's leg, snaps onto it. */
export function moveFree(surface, components, comp, originPinIds, followers, dx, dy) {
  const origin = originPinIds.map(id => surface.getPin(id));
  let cells = [Math.round(dx / surface.pitch), Math.round(dy / surface.pitch)];

  const moving = new Set([comp, ...followers.map(f => f.wire)]);
  const reach = MAGNET_RADIUS * surface.pitch;
  let best = reach;
  for (const other of components) {
    if (moving.has(other)) continue;
    for (const { pinId } of other.pins) {
      const target = surface.getPin(pinId);
      for (const leg of origin) {
        const dist = Math.hypot(leg.x + dx - target.x, leg.y + dy - target.y);
        if (dist >= best) continue;
        best = dist;
        cells = [target.gx - leg.gx, target.gy - leg.gy];
      }
    }
  }
  const pinIds = origin.map(p => pointId(p.gx + cells[0], p.gy + cells[1]));
  return applyFreePins(surface, components, comp, pinIds, followers);
}

/** Moves one leg of a flexible part, or one end of a wire. */
export function moveFreeLeg(comp, legIndex, pinId) {
  if (comp.pins.some((p, i) => i !== legIndex && p.pinId === pinId)) return false;
  comp.pins[legIndex].pinId = pinId;
  return true;
}

/** Quarter turn clockwise around the center. On schematic wires, changes the side of the corner. */
export function rotateFree(surface, components, comp) {
  if (comp.type === 'wire' && surface.kind === 'schematic') {
    comp.bend = comp.bend === 'h' ? 'v' : 'h';
    return true;
  }
  const pins = comp.pins.map(p => surface.getPin(p.pinId));
  const middle = key => Math.floor((Math.min(...pins.map(p => p[key])) + Math.max(...pins.map(p => p[key]))) / 2);
  const [cx, cy] = [middle('gx'), middle('gy')];
  const pinIds = pins.map(p => pointId(cx - (p.gy - cy), cy + (p.gx - cx)));
  return applyFreePins(surface, components, comp, pinIds, findFollowers(components, comp));
}

/** Center of the final position; center() would follow the animation. */
function middleOf(surface, comp) {
  const pins = comp.pins.map(p => surface.getPin(p.pinId));
  return {
    x: pins.reduce((sum, p) => sum + p.x, 0) / pins.length,
    y: pins.reduce((sum, p) => sum + p.y, 0) / pins.length
  };
}

const touches = (path, p) => path.some((q, i) => i > 0 && distanceToSegment(p.x, p.y, path[i - 1], q) < 1);

/** Number of symbols that a wire with this corner would run over. */
function crossedBodies(surface, components, fromId, toId, bend) {
  const path = routeWire(surface.getPin(fromId), surface.getPin(toId), bend);
  return components.filter(c => c.type !== 'wire' && c.pins.length > 1 && touches(path, middleOf(surface, c))).length;
}

/** Corner that avoids running over other parts, which would connect them by accident. */
export function chooseBend(surface, components, fromId, toId) {
  const [a, b] = [surface.getPin(fromId), surface.getPin(toId)];
  const cost = (bend) => {
    const path = routeWire(a, b, bend);
    const legs = components.flatMap(c => c.pins)
      .filter(p => p.pinId !== fromId && p.pinId !== toId && touches(path, surface.getPin(p.pinId))).length;
    return legs + 10 * crossedBodies(surface, components, fromId, toId, bend);
  };
  return cost('v') < cost('h') ? 'v' : 'h';
}
