/**
 * Realistic, animated drawing of the parts, used on the breadboard and on the bench.
 * Each painter works around (0, 0), already rotated along the legs.
 */

import { LED_COLORS, getResistorBands } from './components.js';

const SELECTED = '#38bdf8';

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function strokePath(ctx, path) {
  ctx.beginPath();
  path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
}

function radial(ctx, x, y, r0, r1, ...stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  return g;
}

function linear(ctx, x0, y0, x1, y1, ...stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  return g;
}

function hexAlpha(hex, alpha) {
  return hex + Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, '0');
}

/** Metal legs with a highlight, so they read as wire and not as a line. */
function drawLegs(ctx, paths) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [color, width] of [['#64748b', 3], ['#cbd5e1', 1.8], ['#f8fafc', 0.6]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    paths.forEach(path => strokePath(ctx, path));
  }
}

function drawTip(ctx, p, color = '#64748b') {
  ctx.fillStyle = color;
  circle(ctx, p.x, p.y, 3);
  ctx.fill();
}

/** Text that stays upright whatever the rotation of the part. */
function uprightText(ctx, angle, text, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-angle);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function outline(ctx, selected, color, width = 1) {
  ctx.strokeStyle = selected ? SELECTED : color;
  ctx.lineWidth = selected ? 2.5 : width;
  ctx.stroke();
}

// ----------------------------------------------------
// TWO-LEG BODIES
// ----------------------------------------------------
const BODIES = {
  resistor(ctx, c, { selected, half }) {
    const heat = c.anim.heat ?? 0;
    if (heat > 0.6) {
      ctx.fillStyle = radial(ctx, 0, 0, 2, 26, [0, `rgba(239, 68, 68, ${Math.min(0.6, heat - 0.5)})`], [1, 'rgba(239, 68, 68, 0)']);
      circle(ctx, 0, 0, 26);
      ctx.fill();
    }
    // Dog-bone body
    const w = Math.min(13, half * 0.75);
    ctx.beginPath();
    ctx.roundRect(-w, -5, w * 0.45, 10, 3);
    ctx.roundRect(w * 0.55, -5, w * 0.45, 10, 3);
    ctx.rect(-w * 0.7, -4, w * 1.4, 8);
    ctx.fillStyle = linear(ctx, 0, -5, 0, 5, [0, '#f5ead2'], [0.45, '#e2d4b7'], [1, '#a98f62']);
    if (selected) {
      ctx.save();
      ctx.shadowColor = SELECTED;
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.restore();
    }
    ctx.fill();
    getResistorBands(c.resistance).forEach(({ color }, i) => {
      const x = [-0.78, -0.35, 0.05, 0.78][i] * w;
      const h = i === 0 || i === 3 ? 5 : 4;
      ctx.fillStyle = color;
      ctx.fillRect(x - 1.2, -h, 2.4, h * 2);
    });
    // Cylinder highlight over the bands
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(-w * 0.9, -3.2, w * 1.8, 1.4);
    if (heat > 0.6) {
      ctx.fillStyle = `rgba(220, 38, 38, ${Math.min(0.45, (heat - 0.6) * 0.5)})`;
      ctx.fillRect(-w, -5, w * 2, 10);
    }
  },

  led(ctx, c, { selected, angle }) {
    const { hex } = LED_COLORS[c.color];
    const glow = c.anim.glow ?? 0;
    const r = 8;
    if (glow > 0.02) {
      const reach = r * (1.6 + 3 * glow);
      ctx.fillStyle = radial(ctx, 0, 0, r * 0.4, reach, [0, hexAlpha(hex, 0.75 * glow + 0.1)], [0.5, hexAlpha(hex, 0.28 * glow)], [1, hexAlpha(hex, 0)]);
      circle(ctx, 0, 0, reach);
      ctx.fill();
    }
    // Rim, flat on the cathode side as in the real part
    ctx.beginPath();
    ctx.arc(0, 0, r + 1.8, 0.45, Math.PI * 2 - 0.45);
    ctx.closePath();
    ctx.fillStyle = c.isBurnt ? '#3f3f46' : hexAlpha(hex, 0.55);
    ctx.fill();
    outline(ctx, selected, 'rgba(15, 23, 42, 0.55)');

    circle(ctx, 0, 0, r);
    if (c.isBurnt) {
      ctx.fillStyle = radial(ctx, 0, 0, 1, r, [0, '#09090b'], [1, '#3f3f46']);
      ctx.fill();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      strokePath(ctx, [{ x: -4, y: -4 }, { x: 4, y: 4 }]);
      strokePath(ctx, [{ x: 4, y: -4 }, { x: -4, y: 4 }]);
      return;
    }
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.globalAlpha *= 0.6 + 0.4 * glow;
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.globalAlpha = Math.min(1, ctx.globalAlpha / (0.6 + 0.4 * glow));
    if (glow > 0.02) {
      ctx.fillStyle = radial(ctx, 0, 0, 0, r, [0, `rgba(255, 255, 255, ${0.95 * glow})`], [1, 'rgba(255, 255, 255, 0)']);
      ctx.fill();
    }
    // Reflection always from the top left
    ctx.rotate(-angle);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.ellipse(-3, -3.4, 2.6, 1.5, -0.7, 0, Math.PI * 2);
    ctx.fill();
  },

  lamp(ctx, c, { selected, angle }) {
    const glow = c.anim.glow ?? 0;
    const r = 13;
    if (glow > 0.02) {
      const reach = r * (1.3 + 2.6 * glow);
      ctx.fillStyle = radial(ctx, 0, 0, 2, reach, [0, `rgba(253, 224, 71, ${0.8 * glow})`], [0.5, `rgba(251, 191, 36, ${0.3 * glow})`], [1, 'rgba(251, 191, 36, 0)']);
      circle(ctx, 0, 0, reach);
      ctx.fill();
    }
    // Screw base
    circle(ctx, 0, 0, r + 2);
    ctx.fillStyle = '#94a3b8';
    ctx.fill();
    outline(ctx, selected, '#475569', 1.2);
    // Glass
    circle(ctx, 0, 0, r - 0.5);
    ctx.fillStyle = c.isBurnt
      ? radial(ctx, 0, 0, 2, r, [0, '#18181b'], [1, '#52525b'])
      : radial(ctx, 0, 0, 1, r, [0, glow > 0.02 ? '#fffbeb' : '#e2e8f0'], [1, glow > 0.02 ? '#fde68a' : '#94a3b8']);
    ctx.fill();
    // Filament
    ctx.strokeStyle = c.isBurnt ? '#71717a' : `rgb(${Math.round(120 + 135 * glow)}, ${Math.round(80 + 90 * glow)}, 40)`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-r + 2, 0);
    for (let i = 0; i <= 8; i++) {
      if (c.isBurnt && i === 4) {
        ctx.moveTo(2, 2); // broken
        continue;
      }
      ctx.lineTo(-6 + i * 1.5, i % 2 ? -3.5 : 3.5);
    }
    ctx.lineTo(r - 2, 0);
    ctx.stroke();
    ctx.rotate(-angle);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.beginPath();
    ctx.ellipse(-5, -6, 3.4, 1.7, -0.7, 0, Math.PI * 2);
    ctx.fill();
  },

  buzzer(ctx, c, { selected }) {
    const sound = c.anim.sound ?? 0;
    const wave = c.anim.wave ?? 0;
    for (let i = 0; i < 3 && sound > 0.05; i++) {
      const t = (wave + i / 3) % 1;
      ctx.strokeStyle = `rgba(245, 158, 11, ${(1 - t) * 0.8 * sound})`;
      ctx.lineWidth = 2;
      circle(ctx, 0, 0, 13 + t * 20);
      ctx.stroke();
    }
    ctx.translate(Math.sin(wave * 90) * 0.7 * sound, 0); // vibration
    circle(ctx, 0, 0, 12);
    ctx.fillStyle = radial(ctx, -3, -3, 1, 14, [0, '#3f3f46'], [1, '#09090b']);
    ctx.fill();
    outline(ctx, selected, '#27272a', 1.5);
    circle(ctx, 0, 0, 3.5);
    ctx.fillStyle = '#52525b';
    ctx.fill();
    circle(ctx, 0, 0, 2);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.strokeStyle = '#f87171'; // "+" next to the first leg
    ctx.lineWidth = 1.5;
    strokePath(ctx, [{ x: -10, y: 0 }, { x: -6, y: 0 }]);
    strokePath(ctx, [{ x: -8, y: -2 }, { x: -8, y: 2 }]);
  },

  ldr(ctx, c, { selected, angle }) {
    const light = c.anim.light ?? c.lightLevel;
    circle(ctx, 0, 0, 9);
    ctx.fillStyle = radial(ctx, -2, -2, 1, 10, [0, '#fbbf77'], [1, '#b45309']);
    ctx.fill();
    ctx.fillStyle = `rgba(0, 0, 0, ${0.45 * (1 - light)})`;
    ctx.fill();
    outline(ctx, selected, '#78350f', 1.3);
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    strokePath(ctx, [[-5, -4], [5, -4], [5, 0], [-5, 0], [-5, 4], [5, 4]].map(([x, y]) => ({ x, y })));
    // Falling light rays
    ctx.rotate(-angle);
    for (let i = 0; i < 3; i++) {
      const t = ((c.anim.ray ?? 0) + i / 3) % 1;
      const d = 26 - t * 15;
      ctx.strokeStyle = `rgba(250, 204, 21, ${light * Math.sin(t * Math.PI)})`;
      ctx.lineWidth = 2;
      const x = -d * 0.75 + (i - 1) * 5;
      const y = -d * 0.75 - (i - 1) * 5;
      strokePath(ctx, [{ x, y }, { x: x + 5, y: y + 5 }]);
    }
  },

  battery(ctx, c, { selected, angle }) {
    const w = 38;
    const h = 12;
    ctx.beginPath();
    ctx.roundRect(-w - 4, -4.5, 6, 9, 2); // positive terminal
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-w, -h, w * 2, h * 2, 4);
    ctx.fillStyle = linear(ctx, 0, -h, 0, h, [0, '#475569'], [0.3, '#1e293b'], [1, '#0f172a']);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = linear(ctx, 0, -h, 0, h, [0, '#fcd34d'], [0.4, '#f59e0b'], [1, '#92400e']);
    ctx.fillRect(-w, -h, 26, h * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(-w, -h + 3, w * 2, 3);
    if (!c.isOn) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
      ctx.fillRect(-w, -h, w * 2, h * 2);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.roundRect(-w, -h, w * 2, h * 2, 4);
    outline(ctx, selected, '#0f172a');
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    uprightText(ctx, angle, '+', -w + 12, 0);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px sans-serif';
    uprightText(ctx, angle, `${String(c.voltage).replace('.', ',')}V`, 8, 0);
    uprightText(ctx, angle, '−', w - 6, 0);
  },

  switch(ctx, c, { selected }) {
    const press = c.anim.press ?? 0;
    ctx.beginPath();
    ctx.roundRect(-15, -9, 30, 18, 4);
    ctx.fillStyle = linear(ctx, 0, -9, 0, 9, [0, '#475569'], [1, '#1e293b']);
    ctx.fill();
    outline(ctx, selected, '#0f172a', 1.2);
    if (c.momentary) {
      circle(ctx, 0, 0, 7 - press);
      ctx.fillStyle = press > 0.5 ? '#b91c1c' : '#ef4444';
      ctx.fill();
      return;
    }
    // Sliding actuator: right and green when closed
    ctx.beginPath();
    ctx.roundRect(-11, -4, 22, 8, 4);
    ctx.fillStyle = press > 0.5 ? '#16a34a' : '#0f172a';
    ctx.fill();
    circle(ctx, -7 + 14 * press, 0, 5.5);
    ctx.fillStyle = radial(ctx, -7 + 14 * press - 1.5, -1.5, 0.5, 6, [0, '#ffffff'], [1, '#94a3b8']);
    ctx.fill();
  },

  ammeter: drawMeter,
  voltmeter: drawMeter
};

function drawMeter(ctx, c, { selected, angle }) {
  ctx.rotate(-angle);
  const color = c.type === 'ammeter' ? '#f59e0b' : '#38bdf8';
  ctx.beginPath();
  ctx.roundRect(-21, -16, 42, 32, 5);
  ctx.fillStyle = linear(ctx, 0, -16, 0, 16, [0, '#334155'], [1, '#0f172a']);
  ctx.fill();
  outline(ctx, selected, color, 1.5);
  ctx.beginPath();
  ctx.roundRect(-18, -13, 36, 15, 2);
  ctx.fillStyle = '#bfd8b8';
  ctx.fill();
  ctx.fillStyle = '#14261a';
  ctx.font = 'bold 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(c.formatReading(), 0, -5, 34);
  ctx.fillStyle = color;
  ctx.font = 'bold 10px sans-serif';
  ctx.fillText(c.unit, 0, 9);
}

function drawTwoLegs(ctx, comp, surface, selected) {
  const { a, b, angle, dist, center } = comp.layout(surface);
  drawLegs(ctx, comp.getPaths(surface));

  if (comp.type === 'led' && !surface.sharesPoints) {
    drawTip(ctx, a, '#22c55e'); // anode
    drawTip(ctx, b, '#ef4444'); // cathode
  } else {
    drawTip(ctx, a);
    drawTip(ctx, b);
  }
  if (['ammeter', 'voltmeter'].includes(comp.type)) {
    ctx.fillStyle = '#ef4444';
    circle(ctx, a.x + Math.cos(angle) * 9, a.y + Math.sin(angle) * 9, 3);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(angle);
  ctx.scale(surface.bodyScale, surface.bodyScale);
  BODIES[comp.type](ctx, comp, { selected, angle, half: dist / 2 / surface.bodyScale });
  ctx.restore();
}

// ----------------------------------------------------
// OTHER SHAPES
// ----------------------------------------------------
function drawWire(ctx, comp, surface, selected) {
  const [path] = comp.getPaths(surface);
  const appear = comp.anim.appear ?? 1;
  const shown = path.slice(0, Math.max(2, Math.ceil(path.length * appear)));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.lineWidth = 4;
  strokePath(ctx, shown.map(p => ({ x: p.x + 2, y: p.y + 4 })));
  if (selected) {
    ctx.strokeStyle = SELECTED;
    ctx.lineWidth = 7;
    strokePath(ctx, shown);
  }
  ctx.strokeStyle = comp.color;
  ctx.lineWidth = 4;
  strokePath(ctx, shown);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  strokePath(ctx, shown.map(p => ({ x: p.x, y: p.y - 1 })));

  for (const p of comp.legs(surface)) {
    ctx.fillStyle = '#0f172a';
    circle(ctx, p.x, p.y, 4);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    circle(ctx, p.x, p.y, 2);
    ctx.fill();
  }
}

function drawButton(ctx, comp, surface, selected) {
  const legs = comp.legs(surface);
  const c = comp.center(surface);
  const press = comp.anim.press ?? 0;
  const s = surface.bodyScale;
  const half = 15 * s;

  drawLegs(ctx, legs.map((p) => {
    const inside = { x: c.x + Math.sign(p.x - c.x) * half * 0.8, y: c.y + Math.sign(p.y - c.y) * half * 0.8 };
    return [p, inside];
  }));
  legs.forEach(p => drawTip(ctx, p, '#94a3b8'));

  ctx.beginPath();
  ctx.roundRect(c.x - half, c.y - half, half * 2, half * 2, 4);
  ctx.fillStyle = linear(ctx, 0, c.y - half, 0, c.y + half, [0, '#334155'], [1, '#0f172a']);
  ctx.fill();
  outline(ctx, selected, '#475569', 1.5);
  circle(ctx, c.x, c.y, 10 * s);
  ctx.fillStyle = '#94a3b8';
  ctx.fill();

  // The cap sinks: smaller, darker and with less shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 6 * (1 - press);
  ctx.shadowOffsetY = 3 * (1 - press);
  circle(ctx, c.x, c.y - 1.5 * (1 - press), (8.5 - 1.2 * press) * s);
  ctx.fillStyle = radial(ctx, c.x - 2, c.y - 4, 1, 10 * s, [0, press > 0.5 ? '#0ea5e9' : '#7dd3fc'], [1, press > 0.5 ? '#075985' : '#0284c7']);
  ctx.fill();
  ctx.restore();
}

function drawPotentiometer(ctx, comp, surface, selected) {
  const legs = comp.legs(surface);
  const c = comp.center(surface);
  const s = surface.bodyScale;
  if (surface.sharesPoints) drawLegs(ctx, [[legs[0], legs[2]]]);

  ctx.beginPath();
  ctx.roundRect(c.x - 15 * s, c.y - 15 * s, 30 * s, 30 * s, 6);
  ctx.fillStyle = linear(ctx, 0, c.y - 15 * s, 0, c.y + 15 * s, [0, '#0ea5e9'], [1, '#075985']);
  ctx.fill();
  outline(ctx, selected, '#0c4a6e', 1.5);

  circle(ctx, c.x, c.y, 12 * s);
  ctx.fillStyle = radial(ctx, c.x - 4, c.y - 4, 1, 14 * s, [0, '#ffffff'], [1, '#94a3b8']);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1;
  ctx.stroke();

  const start = Math.PI * 0.75; // 7 o'clock, turning clockwise
  const angle = start + (comp.anim.knob ?? comp.ratio) * Math.PI * 1.5;
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(c.x, c.y, 10 * s, start, angle);
  ctx.stroke();
  ctx.strokeStyle = '#0f172a';
  ctx.lineCap = 'round';
  strokePath(ctx, [
    { x: c.x + Math.cos(angle) * 3 * s, y: c.y + Math.sin(angle) * 3 * s },
    { x: c.x + Math.cos(angle) * 9.5 * s, y: c.y + Math.sin(angle) * 9.5 * s }
  ]);
  legs.forEach((p, i) => {
    if (i !== 1) drawTip(ctx, p, '#94a3b8');
  });
  // The wiper leg is hidden under the knob: show it at the edge of the body
  if (surface.sharesPoints) {
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('cursor', c.x, c.y + 15 * s + 9);
  }
  drawTip(ctx, legs[1], '#f59e0b');
}

function drawTransistor(ctx, comp, surface, selected) {
  const [pC, pB, pE] = comp.legs(surface);
  const s = surface.bodyScale;
  const on = comp.anim.on ?? 0;
  if (surface.sharesPoints) drawLegs(ctx, [[pC, pE]]);

  if (on > 0.02) {
    ctx.fillStyle = radial(ctx, pB.x, pB.y, 4, 22 * s, [0, `rgba(34, 197, 94, ${0.5 * on})`], [1, 'rgba(34, 197, 94, 0)']);
    circle(ctx, pB.x, pB.y, 22 * s);
    ctx.fill();
  }
  // TO-92 case. On the PN2222A the pins are E-B-C from left to right when looking
  // at the flat side, so that side depends on the C -> E direction.
  const angle = Math.atan2(pE.y - pC.y, pE.x - pC.x);
  ctx.beginPath();
  ctx.arc(pB.x, pB.y, 11 * s, angle, angle + Math.PI);
  ctx.closePath();
  ctx.fillStyle = radial(ctx, pB.x, pB.y, 1, 12 * s, [0, '#3f3f46'], [1, '#09090b']);
  ctx.fill();
  outline(ctx, selected, '#52525b', 1.5);

  ctx.font = 'bold 8px sans-serif';
  ctx.textAlign = 'center';
  [[pC, 'C'], [pB, 'B'], [pE, 'E']].forEach(([p, letter]) => {
    drawTip(ctx, p, '#94a3b8');
    ctx.fillStyle = surface.sharesPoints ? '#e2e8f0' : '#334155';
    ctx.fillText(letter, p.x + Math.sin(angle) * 9, p.y - Math.cos(angle) * 9 + 3);
  });
}

function drawPowerModule(ctx, comp, breadboard, selected) {
  const { x, y, w, h, switchX, switchY } = comp.getBounds(breadboard);
  const power = comp.anim.power ?? 1;
  // In a short or overload the indicator blinks, as the regulator protection does
  const alarm = comp.isShorted || comp.isOverloaded;
  const led = alarm && Math.floor(performance.now() / 160) % 2 ? 0 : power;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fillStyle = linear(ctx, x, y, x + w, y + h, [0, '#14532d'], [1, '#052e16']);
  ctx.fill();
  ctx.restore();
  outline(ctx, selected, '#052e16', 2);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('MB-102', x + 5, y + 45);
  ctx.fillText('POWER', x + 8, y + 57);

  // DC jack
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(x - 6, y + 64, 10, 20);
  ctx.fillStyle = '#475569';
  ctx.fillRect(x - 4, y + 68, 6, 12);

  // Power switch: sinks when on
  circle(ctx, switchX, switchY, 10);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  circle(ctx, switchX, switchY - 1.5 * (1 - power), 8.5 - power * 0.8);
  ctx.fillStyle = power > 0.5 ? '#dc2626' : '#64748b';
  ctx.fill();

  if (led > 0.05) {
    const [hex, alpha] = alarm ? ['#ef4444', 0.9] : ['#4ade80', 0.8 * led];
    ctx.fillStyle = radial(ctx, x + 26, y + 115, 1, 14, [0, hexAlpha(hex, alpha)], [1, hexAlpha(hex, 0)]);
    circle(ctx, x + 26, y + 115, 14);
    ctx.fill();
  }
  circle(ctx, x + 26, y + 115, 3.5);
  ctx.fillStyle = led <= 0.05 ? '#14532d' : alarm ? '#fca5a5' : '#86efac';
  ctx.fill();

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '8px sans-serif';
  ctx.fillText(`T:${comp.voltageTop}V`, x + 6, y + 145);
  ctx.fillText(`B:${comp.voltageBottom}V`, x + 6, y + 160);

  comp.legs(breadboard).forEach((p, i) => {
    circle(ctx, p.x, p.y, 4);
    ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#3b82f6';
    ctx.fill();
  });
}

const SHAPES = {
  wire: drawWire,
  button: drawButton,
  potentiometer: drawPotentiometer,
  transistor_npn: drawTransistor,
  power_module: drawPowerModule
};

/** Side view of the drop: the part comes from above and settles in place. */
export function applyPose(ctx, comp, surface) {
  const appear = comp.anim.appear ?? 1;
  const lift = comp.anim.lift ?? 0;
  if (comp.type === 'wire') return;
  const scale = 1 + 0.35 * (1 - appear) + 0.06 * lift;
  if (scale !== 1) {
    const c = comp.center(surface);
    ctx.translate(c.x, c.y);
    ctx.scale(scale, scale);
    ctx.translate(-c.x, -c.y);
  }
  ctx.globalAlpha *= 0.3 + 0.7 * appear;
  if (lift > 0.01 && surface.kind !== 'schematic') {
    ctx.shadowColor = `rgba(0, 0, 0, ${0.45 * lift})`;
    ctx.shadowBlur = 14 * lift;
    ctx.shadowOffsetX = 6 * lift;
    ctx.shadowOffsetY = 12 * lift;
  }
}

export function drawPhysical(ctx, comp, surface, selected = false) {
  ctx.save();
  applyPose(ctx, comp, surface);
  (SHAPES[comp.type] ?? drawTwoLegs)(ctx, comp, surface, selected);
  ctx.restore();

  if (comp.label && surface.showLabels) {
    const c = comp.center(surface);
    ctx.fillStyle = '#a5f3fc';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(comp.label, c.x, c.y - (comp.bodyRadius + 6) * surface.bodyScale);
  }
}
