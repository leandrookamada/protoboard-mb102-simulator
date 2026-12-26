/** Rails have 50 holes: 10 blocks of 5, centered on the 63 columns (3-7, 9-13, ... 57-61). */
export function isRailColumn(col) {
  return col >= 3 && col <= 61 && (col - 3) % 6 !== 5;
}

/**
 * Breadboard Engine for MB-102 (830 Holes)
 * Models physical hole layout, coordinates, and electrical connectivity groups.
 */

export class BreadboardModel {
  constructor() {
    this.cols = 63;
    this.rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    
    // Geometry constants (in canvas pixels)
    this.pitch = 18; // distance between pin centers
    this.margin = { top: 40, left: 60 };
    this.centerDividerHeight = 22; // space between e and f
    this.powerRailOffset = 26; // space between power rails and terminal strips
    
    this.pins = new Map(); // id -> { id, label, x, y, type, col, row, rail, group }
    this.groups = new Map(); // groupId -> Set of pinIds
    
    this.initLayout();
  }

  initLayout() {
    let currentY = this.margin.top;

    // --- TOP POWER RAILS (Negative and Positive) ---
    // Rail: Top Minus (-)
    for (let c = 1; c <= this.cols; c++) {
      if (!isRailColumn(c)) continue;
      const pinId = `TP_MINUS_${c}`;
      const x = this.margin.left + (c - 1) * this.pitch;
      const y = currentY;
      const group = 'TOP_MINUS';
      this.addPin(pinId, `-`, x, y, 'rail', c, null, 'TOP_MINUS', group);
    }
    currentY += this.pitch;

    // Rail: Top Plus (+)
    for (let c = 1; c <= this.cols; c++) {
      if (!isRailColumn(c)) continue;
      const pinId = `TP_PLUS_${c}`;
      const x = this.margin.left + (c - 1) * this.pitch;
      const y = currentY;
      const group = 'TOP_PLUS';
      this.addPin(pinId, `+`, x, y, 'rail', c, null, 'TOP_PLUS', group);
    }
    
    currentY += this.powerRailOffset;

    // --- TERMINAL STRIPS A to E (Columns 1 to 63) ---
    const upperRows = ['a', 'b', 'c', 'd', 'e'];
    for (let rIdx = 0; rIdx < upperRows.length; rIdx++) {
      const row = upperRows[rIdx];
      const y = currentY + rIdx * this.pitch;
      for (let c = 1; c <= this.cols; c++) {
        const pinId = `${row}${c}`;
        const x = this.margin.left + (c - 1) * this.pitch;
        const group = `COL_UPPER_${c}`; // All a-e pins in column c are connected
        this.addPin(pinId, `${row}${c}`, x, y, 'terminal', c, row, null, group);
      }
    }

    currentY += (upperRows.length - 1) * this.pitch + this.centerDividerHeight;

    // --- TERMINAL STRIPS F to J (Columns 1 to 63) ---
    const lowerRows = ['f', 'g', 'h', 'i', 'j'];
    for (let rIdx = 0; rIdx < lowerRows.length; rIdx++) {
      const row = lowerRows[rIdx];
      const y = currentY + rIdx * this.pitch;
      for (let c = 1; c <= this.cols; c++) {
        const pinId = `${row}${c}`;
        const x = this.margin.left + (c - 1) * this.pitch;
        const group = `COL_LOWER_${c}`; // All f-j pins in column c are connected
        this.addPin(pinId, `${row}${c}`, x, y, 'terminal', c, row, null, group);
      }
    }

    currentY += (lowerRows.length - 1) * this.pitch + this.powerRailOffset;

    // --- BOTTOM POWER RAILS (Positive and Negative) ---
    // Rail: Bottom Plus (+)
    for (let c = 1; c <= this.cols; c++) {
      if (!isRailColumn(c)) continue;
      const pinId = `BP_PLUS_${c}`;
      const x = this.margin.left + (c - 1) * this.pitch;
      const y = currentY;
      const group = 'BOTTOM_PLUS';
      this.addPin(pinId, `+`, x, y, 'rail', c, null, 'BOTTOM_PLUS', group);
    }
    currentY += this.pitch;

    // Rail: Bottom Minus (-)
    for (let c = 1; c <= this.cols; c++) {
      if (!isRailColumn(c)) continue;
      const pinId = `BP_MINUS_${c}`;
      const x = this.margin.left + (c - 1) * this.pitch;
      const y = currentY;
      const group = 'BOTTOM_MINUS';
      this.addPin(pinId, `-`, x, y, 'rail', c, null, 'BOTTOM_MINUS', group);
    }
  }

  addPin(id, label, x, y, type, col, row, rail, group) {
    const pin = { id, label, x, y, type, col, row, rail, group };
    this.pins.set(id, pin);

    if (!this.groups.has(group)) {
      this.groups.set(group, new Set());
    }
    this.groups.get(group).add(id);
  }

  getPin(id) {
    return this.pins.get(id);
  }

  /** Human-readable hole name, e.g. "E10" or "barramento (+) superior, coluna 10". */
  describePin(id) {
    const pin = this.getPin(id);
    if (!pin) return 'livre';
    if (pin.type === 'terminal') return id.toUpperCase();
    const side = pin.rail.startsWith('TOP') ? 'superior' : 'inferior';
    return `barramento (${pin.label}) ${side}, coluna ${pin.col}`;
  }

  getGroupPins(groupId) {
    return this.groups.get(groupId) || new Set();
  }

  findNearestPin(x, y, maxDistance = 14) {
    let nearest = null;
    let minDistSq = maxDistance * maxDistance;

    for (const pin of this.pins.values()) {
      const dx = pin.x - x;
      const dy = pin.y - y;
      const distSq = dx * dx + dy * dy;
      if (distSq < minDistSq) {
        minDistSq = distSq;
        nearest = pin;
      }
    }
    return nearest;
  }

  getDimensions() {
    const width = this.margin.left * 2 + (this.cols - 1) * this.pitch;
    const height = this.margin.top * 2 + 10 * this.pitch + this.centerDividerHeight + this.powerRailOffset * 2;
    return { width, height };
  }
}
