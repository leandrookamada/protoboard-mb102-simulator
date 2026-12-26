/**
 * Placement rules: where each component leg goes, which holes are taken,
 * and how components move on the board.
 */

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
