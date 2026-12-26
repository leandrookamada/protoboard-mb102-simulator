/**
 * School-style schematic symbols. Each one is drawn around (0, 0) with its
 * terminals at (-half, 0) and (half, 0), black lines on paper.
 */

import { LED_COLORS, formatResistance } from './components.js';
import { applyPose } from './physical.js';

const INK = '#0f172a';
const SELECTED = '#0284c7';

function line(ctx, ...points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function arrow(ctx, x0, y0, x1, y1, size = 5) {
  const angle = Math.atan2(y1 - y0, x1 - x0);
  line(ctx, [x0, y0], [x1, y1]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - Math.cos(angle - 0.45) * size, y1 - Math.sin(angle - 0.45) * size);
  ctx.lineTo(x1 - Math.cos(angle + 0.45) * size, y1 - Math.sin(angle + 0.45) * size);
  ctx.closePath();
  ctx.fill();
}

/** Leads from the terminals to the symbol, which occupies [-inner, inner]. */
function leads(ctx, half, inner) {
  line(ctx, [-half, 0], [-inner, 0]);
  line(ctx, [inner, 0], [half, 0]);
}

function zigzag(ctx, width = 18, height = 7) {
  const points = [[-width, 0]];
  for (let i = 0; i < 6; i++) points.push([-width + (width / 6) * (2 * i + 1), i % 2 ? height : -height]);
  points.push([width, 0]);
  line(ctx, ...points);
}

function upright(ctx, angle, text, x = 0, y = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-angle);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}

function halo(ctx, r, rgb, alpha) {
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  circle(ctx, 0, 0, r);
  ctx.fill();
}

function cross(ctx, size) {
  ctx.save();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 2.5;
  line(ctx, [-size, -size], [size, size]);
  line(ctx, [size, -size], [-size, size]);
  ctx.restore();
}

function meter(ctx, c, half, angle) {
  leads(ctx, half, 15);
  circle(ctx, 0, 0, 15);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.font = 'bold 17px serif';
  upright(ctx, angle, c.unit);
  ctx.font = 'bold 11px sans-serif';
  upright(ctx, angle, '+', -22, -8);
}

const TWO_LEG_SYMBOLS = {
  resistor(ctx, c, half) {
    leads(ctx, half, 18);
    zigzag(ctx);
  },

  // One cell: the long thin plate is the positive pole
  battery(ctx, c, half, angle) {
    leads(ctx, half, 4);
    line(ctx, [-4, -15], [-4, 15]);
    ctx.save();
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'butt';
    line(ctx, [4, -7], [4, 7]);
    ctx.restore();
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 13px sans-serif';
    upright(ctx, angle, '+', -13, -10);
    ctx.fillStyle = '#2563eb';
    upright(ctx, angle, '−', 13, -10);
  },

  lamp(ctx, c, half) {
    const glow = c.anim.glow ?? 0;
    if (glow > 0.02) halo(ctx, 18 + 26 * glow, '250, 204, 21', 0.85 * glow);
    leads(ctx, half, 14);
    circle(ctx, 0, 0, 14);
    ctx.fillStyle = glow > 0.02 ? `rgba(253, 224, 71, ${glow})` : '#ffffff';
    ctx.fill();
    ctx.stroke();
    const d = 14 * Math.SQRT1_2;
    line(ctx, [-d, -d], [d, d]);
    line(ctx, [d, -d], [-d, d]);
    if (c.isBurnt) cross(ctx, 18);
  },

  led(ctx, c, half) {
    const { hex } = LED_COLORS[c.color];
    const glow = c.anim.glow ?? 0;
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ');
    if (glow > 0.02) halo(ctx, 18 + 24 * glow, c.color === 'white' ? '250, 204, 21' : rgb, 0.7 * glow);
    leads(ctx, half, 9);
    ctx.beginPath();
    ctx.moveTo(-9, -10);
    ctx.lineTo(-9, 10);
    ctx.lineTo(9, 0);
    ctx.closePath();
    ctx.fillStyle = `rgba(${rgb}, ${0.25 + 0.75 * glow})`;
    ctx.fill();
    ctx.stroke();
    line(ctx, [9, -10], [9, 10]);
    ctx.save();
    ctx.lineWidth = 1.4;
    ctx.fillStyle = ctx.strokeStyle;
    arrow(ctx, 1, -12, 8, -20);
    arrow(ctx, 8, -11, 15, -19);
    ctx.restore();
    if (c.isBurnt) cross(ctx, 13);
  },

  switch(ctx, c, half) {
    const press = c.anim.press ?? 0;
    ctx.fillStyle = '#ffffff';
    leads(ctx, half, 14);
    if (c.momentary) {
      const y = -10 + 7 * press; // bar goes down over the contacts
      line(ctx, [-16, y], [16, y]);
      line(ctx, [0, y], [0, y - 9]);
      line(ctx, [-5, y - 9], [5, y - 9]);
    } else {
      const angle = -0.55 * (1 - press);
      line(ctx, [-14, 0], [-14 + Math.cos(angle) * 28, Math.sin(angle) * 28]);
    }
    for (const x of [-14, 14]) {
      circle(ctx, x, 0, 3);
      ctx.fill();
      ctx.stroke();
    }
  },

  ldr(ctx, c, half) {
    leads(ctx, half, 18);
    circle(ctx, 0, 0, 18);
    ctx.stroke();
    zigzag(ctx, 13, 5);
    line(ctx, [-18, 0], [-13, 0]);
    line(ctx, [13, 0], [18, 0]);
    // Light arrows: stronger with more light, moving towards the sensor
    const light = c.anim.light ?? c.lightLevel;
    const shift = Math.sin((c.anim.ray ?? 0) * Math.PI * 2) * 1.5;
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = `rgba(202, 138, 4, ${0.25 + 0.75 * light})`;
    ctx.lineWidth = 1.6;
    arrow(ctx, -27 + shift, -27 + shift, -15 + shift, -15 + shift);
    arrow(ctx, -17 + shift, -32 + shift, -6 + shift, -20 + shift);
    ctx.restore();
  },

  buzzer(ctx, c, half, angle) {
    const sound = c.anim.sound ?? 0;
    leads(ctx, half, 12);
    ctx.beginPath();
    ctx.arc(0, 0, 13, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = 'bold 11px sans-serif';
    upright(ctx, angle, '+', -20, -8);
    for (let i = 0; i < 3 && sound > 0.05; i++) {
      const t = ((c.anim.wave ?? 0) + i / 3) % 1;
      ctx.strokeStyle = `rgba(217, 119, 6, ${(1 - t) * sound})`;
      ctx.beginPath();
      ctx.arc(0, 0, 17 + t * 14, -Math.PI * 0.75, -Math.PI * 0.25);
      ctx.stroke();
    }
  },

  ammeter: meter,
  voltmeter: meter
};

function drawTwoLegs(ctx, comp, surface) {
  const { angle, dist, center } = comp.layout(surface);
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(angle);
  TWO_LEG_SYMBOLS[comp.type](ctx, comp, dist / 2, angle);
  ctx.restore();
}

const SHAPES = {
  wire(ctx, comp, surface) {
    const [path] = comp.getPaths(surface);
    line(ctx, ...path.map(p => [p.x, p.y]));
  },

  ground(ctx, comp, surface) {
    const [p] = comp.legs(surface);
    line(ctx, [p.x, p.y], [p.x, p.y + 10]);
    [[12, 10], [8, 15], [4, 20]].forEach(([w, y]) => line(ctx, [p.x - w, p.y + y], [p.x + w, p.y + y]));
  },

  // Resistor with the wiper arrow touching its middle
  potentiometer(ctx, comp, surface) {
    const [t1, wiper, t2] = comp.legs(surface);
    const c = comp.center(surface);
    const angle = Math.atan2(t2.y - t1.y, t2.x - t1.x);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(angle);
    const half = Math.hypot(t2.x - t1.x, t2.y - t1.y) / 2;
    leads(ctx, half, 18);
    zigzag(ctx);
    const side = Math.hypot(wiper.x - c.x, wiper.y - c.y);
    const x = -11 + 22 * (comp.anim.knob ?? comp.ratio);
    ctx.fillStyle = ctx.strokeStyle;
    line(ctx, [0, -side], [0, -side + 10], [x, -side + 10]);
    arrow(ctx, x, -side + 10, x, -8, 6);
    ctx.restore();
  },

  transistor_npn(ctx, comp, surface) {
    const [col, base, emi] = comp.legs(surface);
    const c = comp.center(surface);
    // Drawn with base on the left and collector on top; rotated to match the legs
    const mid = { x: (col.x + emi.x) / 2, y: (col.y + emi.y) / 2 };
    const angle = Math.atan2(mid.y - base.y, mid.x - base.x);
    const on = comp.anim.on ?? 0;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(angle);
    if (on > 0.02) halo(ctx, 34, '34, 197, 94', 0.5 * on);
    circle(ctx, 4, 0, 21);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fill();
    ctx.stroke();
    line(ctx, [-18, 0], [-6, 0]);
    ctx.save();
    ctx.lineWidth = 3.5;
    line(ctx, [-6, -12], [-6, 12]);
    ctx.restore();
    line(ctx, [-6, -6], [18, -20], [18, -36]);
    line(ctx, [18, 20], [18, 36]);
    ctx.fillStyle = ctx.strokeStyle;
    line(ctx, [-6, 6], [18, 20]);
    arrow(ctx, -6, 6, 13, 17, 8);
    ctx.restore();
  }
};

/** Text shown next to the symbol: reference and value. */
function captionOf(comp) {
  switch (comp.type) {
    case 'resistor': return [comp.label, formatResistance(comp.resistance)];
    case 'battery': return [comp.label, `${String(comp.voltage).replace('.', ',')} V${comp.isOn ? '' : ' (desligada)'}`];
    case 'lamp': return [comp.label, `${formatResistance(comp.resistance)}`];
    case 'potentiometer': return [comp.label, formatResistance(comp.totalResistance)];
    case 'ammeter':
    case 'voltmeter': return [comp.label, comp.formatReading()];
    default: return comp.label ? [comp.label] : [];
  }
}

function drawCaption(ctx, comp, surface) {
  const [label, value] = captionOf(comp);
  if (!label) return;
  const legs = comp.legs(surface);
  const last = legs[legs.length - 1];
  const vertical = Math.abs(last.y - legs[0].y) > Math.abs(last.x - legs[0].x);
  const c = comp.center(surface);
  const isMeter = comp.type === 'ammeter' || comp.type === 'voltmeter';

  ctx.textBaseline = 'middle';
  ctx.textAlign = vertical ? 'left' : 'center';
  const x = vertical ? c.x + (comp.type === 'transistor_npn' ? 34 : 24) : c.x;
  const labelY = vertical ? c.y - (value ? 8 : 0) : c.y + (value ? 25 : 27);
  ctx.fillStyle = '#1e3a8a';
  ctx.font = 'italic bold 13px serif';
  if (value && !vertical) {
    // Single line: "R1 = 100Ω"
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = isMeter ? '#b45309' : '#1e3a8a';
    ctx.fillText(`${label} = ${value}`, x, labelY);
    return;
  }
  ctx.fillText(label, x, labelY);
  if (!value) return;
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = isMeter ? '#b45309' : '#1e3a8a';
  ctx.fillText(value, x, labelY + 16);
}

export function drawSymbol(ctx, comp, surface, selected = false) {
  ctx.save();
  applyPose(ctx, comp, surface);
  ctx.strokeStyle = selected ? SELECTED : INK;
  ctx.lineWidth = selected ? 3 : 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  (SHAPES[comp.type] ?? drawTwoLegs)(ctx, comp, surface);
  if (surface.showLabels) drawCaption(ctx, comp, surface);
  ctx.restore();
}
