import test from 'node:test';
import assert from 'node:assert/strict';
import { solveDC, diodeCurrent, npnTerminalCurrents } from '../engine/solver.js';

const near = (actual, expected, tol) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} should be ${expected} ± ${tol}`);

test('voltage divider', () => {
  const { voltages, converged } = solveDC({
    nodeCount: 3,
    fixed: new Map([[0, 0], [1, 5]]),
    resistors: [{ a: 1, b: 2, r: 1000 }, { a: 2, b: 0, r: 4000 }]
  });
  assert.ok(converged);
  near(voltages[2], 4, 1e-5);
});

test('unbalanced Wheatstone bridge', () => {
  // Nodes: 0=GND 1=10V 2,3=bridge.
  const { voltages } = solveDC({
    nodeCount: 4,
    fixed: new Map([[0, 0], [1, 10]]),
    resistors: [
      { a: 1, b: 2, r: 200 }, { a: 2, b: 0, r: 100 },
      { a: 1, b: 3, r: 100 }, { a: 3, b: 0, r: 100 },
      { a: 2, b: 3, r: 100 }
    ]
  });
  const kcl2 = (10 - voltages[2]) / 200 - voltages[2] / 100 + (voltages[3] - voltages[2]) / 100;
  const kcl3 = (10 - voltages[3]) / 100 - voltages[3] / 100 - (voltages[3] - voltages[2]) / 100;
  near(kcl2, 0, 1e-8);
  near(kcl3, 0, 1e-8);
  // 2.5*V2 - V3 = 5 and 3*V3 - V2 = 10
  near(voltages[2], 25 / 6.5, 1e-5);
  near(voltages[3], 30 / 6.5, 1e-5);
});

test('random networks converge and satisfy Kirchhoff at every free node', () => {
  let seed = 42;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = n => Math.floor(rnd() * n);

  for (let run = 0; run < 500; run++) {
    const nodeCount = 4 + pick(8);
    const net = { nodeCount, fixed: new Map([[0, 0], [1, rnd() < 0.5 ? 5 : 3.3]]), resistors: [], diodes: [], npns: [] };
    // Junctions always behind a series resistance, as the simulator builds them
    const withSeries = (from, r) => {
      const inner = net.nodeCount++;
      net.resistors.push({ a: from, b: inner, r });
      return inner;
    };
    for (let i = 0; i < 8; i++) net.resistors.push({ a: pick(nodeCount), b: pick(nodeCount), r: 10 ** (rnd() * 6) });
    for (let i = 0; i < pick(4); i++) net.diodes.push({ a: withSeries(pick(nodeCount), 8), k: pick(nodeCount), is: 1e-18, nvt: 0.05 });
    for (let i = 0; i < pick(4); i++) net.npns.push({ c: pick(nodeCount), b: withSeries(pick(nodeCount), 10), e: pick(nodeCount), is: 1e-14, bf: 150, br: 4, vt: 0.02585 });

    const { voltages: v, converged } = solveDC(net);
    assert.ok(converged, `run ${run} did not converge`);

    const leaving = new Float64Array(net.nodeCount);
    net.resistors.forEach(({ a, b, r }) => { const i = (v[a] - v[b]) / r; leaving[a] += i; leaving[b] -= i; });
    net.diodes.forEach(d => { const i = diodeCurrent(d, v); leaving[d.a] += i; leaving[d.k] -= i; });
    net.npns.forEach(q => { const { ic, ib } = npnTerminalCurrents(q, v); leaving[q.c] += ic; leaving[q.b] += ib; leaving[q.e] -= ic + ib; });
    leaving.forEach((i, node) => {
      if (!net.fixed.has(node)) near(i, 0, 1e-5);
    });
  }
});
