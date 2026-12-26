import { drawPhysical } from './physical.js';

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
    this.kind = 'breadboard';
    this.bodyScale = 1;
    this.sharesPoints = false; // one leg per hole
    this.cache = null; // prerendered board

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

  wireNodes(wire) {
    return wire.pins.map(p => p.pinId);
  }

  wireFlows(wire) {
    return [{ path: wire.getPaths(this)[0], current: wire.segments[0]?.current ?? 0 }];
  }

  probePoint(pinId) {
    return pinId;
  }

  prepare() {}

  drawJunctions() {}

  drawComponent(ctx, comp, selected) {
    drawPhysical(ctx, comp, this, selected);
  }

  getTooltip(pin) {
    return pin.type === 'terminal' ? pin.id.toUpperCase() : `${pin.label} col ${pin.col}`;
  }

  /** The board never changes, so it is rendered once per zoom level. */
  drawBackground(ctx, rect, scale) {
    const pad = 40; // room for the shadow
    const { width, height } = this.getDimensions();
    if (this.cache?.scale !== scale) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil((width + pad * 2) * scale);
      canvas.height = Math.ceil((height + pad * 2) * scale);
      const c = canvas.getContext('2d');
      c.scale(scale, scale);
      c.translate(pad, pad);
      this.renderBody(c);
      this.renderHoles(c);
      this.cache = { scale, canvas };
    }
    ctx.drawImage(this.cache.canvas, -pad, -pad, this.cache.canvas.width / scale, this.cache.canvas.height / scale);
  }

  renderBody(ctx) {
    const { width, height } = this.getDimensions();
    const { left } = this.margin;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 25;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, 14);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Central trough between E and F
    const troughY = (this.getPin('e1').y + this.getPin('f1').y) / 2;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(left - 15, troughY - 2, (this.cols - 1) * this.pitch + 30, 4);

    // Power rail lines
    ctx.lineWidth = 1.8;
    for (const [rail, color] of [['TP_MINUS', '#3b82f6'], ['TP_PLUS', '#ef4444'], ['BP_PLUS', '#ef4444'], ['BP_MINUS', '#3b82f6']]) {
      const { y } = this.getPin(`${rail}_3`);
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(left - 10, y);
      ctx.lineTo(left + (this.cols - 1) * this.pitch + 10, y);
      ctx.stroke();
    }

    // Column numbers and row letters
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    for (let c = 1; c <= this.cols; c++) {
      if (c !== 1 && c % 5 !== 0 && c !== this.cols) continue;
      const a = this.getPin(`a${c}`);
      const j = this.getPin(`j${c}`);
      ctx.fillText(c, a.x, a.y - 12);
      ctx.fillText(c, j.x, j.y + 18);
    }
    for (const r of this.rows) {
      const first = this.getPin(`${r}1`);
      const last = this.getPin(`${r}${this.cols}`);
      ctx.fillText(r.toUpperCase(), first.x - 22, first.y + 3);
      ctx.fillText(r.toUpperCase(), last.x + 22, last.y + 3);
    }

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('MB-102 Solderless Breadboard (830 Holes)', width / 2, height - 12);
    ctx.restore();
  }

  renderHoles(ctx) {
    for (const pin of this.pins.values()) {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(pin.x - 4, pin.y - 4, 8, 8);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(pin.x - 2, pin.y - 2, 4, 4);
    }
  }

  /** Highlights every hole connected to this one. */
  drawHighlight(ctx, pin) {
    ctx.save();
    ctx.fillStyle = 'rgba(6, 182, 212, 0.35)';
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 1.5;
    for (const id of this.getGroupPins(pin.group)) {
      const p = this.getPin(id);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}
