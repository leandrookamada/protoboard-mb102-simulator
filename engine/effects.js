/**
 * Animation primitives: easing, particles and the moving dots of the current.
 */

import { pathLength, pointAt } from './geometry.js';

const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

export function prefersReducedMotion() {
  return Boolean(reducedMotion?.matches);
}

/** Frame-rate independent exponential easing. */
export function ease(current, target, dt, rate) {
  if (prefersReducedMotion()) return target;
  const next = target + (current - target) * Math.exp(-rate * dt);
  return Math.abs(next - target) < 1e-4 ? target : next;
}

// ----------------------------------------------------
// PARTICLES
// ----------------------------------------------------
const rand = (min, max) => min + Math.random() * (max - min);

export class ParticleSystem {
  constructor() {
    this.items = [];
  }

  add(item) {
    if (!prefersReducedMotion() && this.items.length < 300) this.items.push({ age: 0, ...item });
  }

  smoke(x, y, amount = 1) {
    for (let i = 0; i < amount; i++) {
      this.add({ kind: 'smoke', x: x + rand(-4, 4), y: y - 4, vx: rand(-6, 6), vy: rand(-34, -18), size: rand(3, 6), life: rand(0.9, 1.7) });
    }
  }

  sparks(x, y, amount = 1) {
    for (let i = 0; i < amount; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(50, 170);
      this.add({ kind: 'spark', x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 30, size: rand(1, 2.2), life: rand(0.2, 0.5) });
    }
  }

  ring(x, y, color = '#22d3ee') {
    this.add({ kind: 'ring', x, y, vx: 0, vy: 0, size: 5, life: 0.45, color });
  }

  flash(x, y) {
    this.add({ kind: 'flash', x, y, vx: 0, vy: 0, size: 34, life: 0.25 });
  }

  burn(x, y) {
    this.flash(x, y);
    this.sparks(x, y, 18);
    this.smoke(x, y, 10);
  }

  update(dt) {
    for (const p of this.items) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'spark') p.vy += 320 * dt;
    }
    this.items = this.items.filter(p => p.age < p.life);
  }

  draw(ctx) {
    ctx.save();
    for (const p of this.items) {
      const t = p.age / p.life;
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      if (p.kind === 'smoke') {
        ctx.globalAlpha = (1 - t) * 0.45;
        ctx.fillStyle = '#6b7280';
        ctx.arc(p.x, p.y, p.size * (1 + t * 2), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = t < 0.5 ? '#fde047' : '#fb923c';
        ctx.lineWidth = p.size;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5 * (1 - t);
        ctx.arc(p.x, p.y, p.size + t * 16, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        g.addColorStop(0, '#fff7ed');
        g.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = g;
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

// ----------------------------------------------------
// CURRENT FLOW
// ----------------------------------------------------
const FLOW_MIN_CURRENT = 5e-6; // A, below this nothing visible moves
const DOT_SPACING = 15;

/** Dots per second grow slowly with the current, so 1 mA and 1 A are both readable. */
export function flowSpeed(current) {
  const abs = Math.abs(current);
  if (abs < FLOW_MIN_CURRENT) return 0;
  return Math.sign(current) * Math.min(170, 34 * Math.pow(abs / 0.01, 0.4));
}

/** Moving dots along paths, in the conventional direction of the current (+ to -). */
export class CurrentFlow {
  constructor() {
    this.phases = new Map();
  }

  /** @param {{ key: string, path: {x,y}[], current: number }[]} flows */
  draw(ctx, flows, dt, color) {
    const phases = new Map();
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 0.8;

    for (const { key, path, current } of flows) {
      const speed = flowSpeed(current);
      if (speed === 0) continue;
      const step = prefersReducedMotion() ? 0 : speed * dt;
      const phase = ((((this.phases.get(key) ?? 0) + step) % DOT_SPACING) + DOT_SPACING) % DOT_SPACING;
      phases.set(key, phase);

      const total = pathLength(path);
      for (let d = phase; d < total; d += DOT_SPACING) {
        const p = pointAt(path, d);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
    this.phases = phases;
  }
}
