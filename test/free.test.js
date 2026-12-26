import test from 'node:test';
import assert from 'node:assert/strict';
import { BenchSurface, SchematicSurface } from '../engine/surface.js';
import { BreadboardModel } from '../engine/breadboard.js';
import { CircuitSimulator } from '../engine/simulator.js';
import { SAMPLE_CIRCUITS, BENCH_CIRCUITS, SCHEMATIC_CIRCUITS } from '../engine/circuits.js';
import { createComponent, assignLabels, formatSI } from '../engine/components.js';
import { chooseBend, findFollowers, moveFree, planFreePlacement, rotateFree } from '../engine/placement.js';
import { buildBenchSteps, buildCalculations } from '../engine/guide.js';

const near = (actual, expected, tol) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} should be ${expected} ± ${tol}`);
const put = (type, props, ...points) => {
  const c = createComponent(type, props);
  points.forEach(([x, y], i) => c.setPinConnection(i, `p:${x}:${y}`));
  return c;
};
const wire = (a, b, bend = 'h') => Object.assign(put('wire', {}, a, b), { bend });
const holes = c => c.pins.map(p => p.pinId);
const bench = new BenchSurface();
const paper = new SchematicSurface();
function simulate(surface, components) {
  assignLabels(components);
  const sim = new CircuitSimulator(surface, null);
  return { sim, result: sim.step(components), get: label => components.find(c => c.label === label) };
}
const preset = (surface, list, id) => simulate(surface, list.find(c => c.id === id).load());

test('schematic: Ohm law, with ammeter in series and voltmeter in parallel', () => {
  const { get, result } = preset(paper, SCHEMATIC_CIRCUITS, 'schematic_ohm');
  assert.equal(formatSI(get('A1').reading, 'A'), '90 mA');
  assert.equal(formatSI(get('V1').reading, 'V'), '9 V');
  near(result.totalPower, 810, 0.1);
  assert.deepEqual(result.logs, []);
});

test('schematic: series divides the voltage, parallel divides the current', () => {
  const series = preset(paper, SCHEMATIC_CIRCUITS, 'schematic_series');
  near(series.get('A1').reading, 0.02, 1e-6);
  near(series.get('R3').voltageDrop, 6, 1e-3);

  const parallel = preset(paper, SCHEMATIC_CIRCUITS, 'schematic_parallel');
  near(parallel.get('A2').reading, 0.12, 1e-4);
  near(parallel.get('A3').reading, 0.06, 1e-4);
  near(parallel.get('A1').reading, 0.18, 1e-4);
});

test('schematic: each lamp has its own switch', () => {
  const { sim, get } = preset(paper, SCHEMATIC_CIRCUITS, 'schematic_lamps');
  assert.ok(get('L1').brightness > 0.9);
  assert.equal(get('L2').brightness, 0);
  get('S1').isPressed = false;
  get('S2').isPressed = true;
  sim.step(sim.components);
  assert.equal(get('L1').brightness, 0);
  assert.ok(get('L2').brightness > 0.9);
});

test('schematic: night light follows the LDR, with ground symbols closing the circuit', () => {
  const { sim, get } = preset(paper, SCHEMATIC_CIRCUITS, 'schematic_night_light');
  assert.equal(get('D1').brightness, 0);
  get('LDR1').setLightLevel(0.1);
  sim.step(sim.components);
  assert.ok(get('D1').brightness > 0.6);
});

test('bench presets work and report nothing wrong', () => {
  const led = preset(bench, BENCH_CIRCUITS, 'bench_led');
  near(led.get('D1').current * 1000, 14.7, 0.5);
  assert.deepEqual(led.result.logs, []);

  const lamp = preset(bench, BENCH_CIRCUITS, 'bench_lamp');
  assert.equal(lamp.result.status, 'open');
  lamp.get('S1').toggle();
  assert.equal(lamp.sim.step(lamp.sim.components).status, 'ok');
  assert.ok(lamp.get('L1').brightness > 0.9);

  const parallel = preset(bench, BENCH_CIRCUITS, 'bench_parallel');
  near(parallel.sim.measureVoltage('p:0:10', 'p:16:10'), 3, 0.05);
  assert.ok(parallel.get('D1').brightness > 0 && parallel.get('D2').brightness > 0);
  assert.ok(parallel.result.totalCurrent < 40); // cells in series are not added up
});

test('schematic wires: T connects, plain crossing does not', () => {
  const battery = put('battery', { voltage: 10 }, [0, 0], [0, 4]);
  const main = wire([0, 0], [10, 0]);
  const tee = put('resistor', { val: 100 }, [5, 0], [5, 4]); // touches the middle of the wire
  const back = wire([5, 4], [0, 4]);
  const { sim } = simulate(paper, [battery, main, tee, back]);
  near(tee.current, 0.1, 1e-5);
  near(sim.measureVoltage('p:3:0'), 10, 1e-3); // probing the middle of a wire
  assert.deepEqual(main.segments.map(s => Math.round(s.current * 1000)), [100, 0]);

  const crossing = wire([7, -3], [7, 3]);
  const { sim: other } = simulate(paper, [battery, main, tee, back, crossing]);
  assert.equal(other.measureVoltage('p:7:3'), 0);
});

test('wire currents obey Kirchhoff on the breadboard, including the strips', () => {
  const board = new BreadboardModel();
  const components = SAMPLE_CIRCUITS[0].load();
  const result = new CircuitSimulator(board, null).step(components);
  const led = components.find(c => c.type === 'led');
  const [plus, minus] = components.filter(c => c.type === 'wire');
  near(plus.segments[0].current, led.current, 1e-7); // rail -> hole
  near(minus.segments[0].current, led.current, 1e-7); // hole -> GND
  assert.ok(result.stripFlows.length >= 4);
  result.stripFlows.forEach(f => near(Math.abs(f.current), led.current, 1e-7));
});

test('parallel wires share the current and a loop never breaks the solver', () => {
  const [w1, w2] = [wire([0, 0], [4, 0]), wire([0, 0], [4, 0])];
  const r = put('resistor', { val: 100 }, [4, 0], [4, 4]);
  simulate(bench, [put('battery', { voltage: 10 }, [0, 0], [0, 4]), w1, w2, r, wire([4, 4], [0, 4])]);
  near(w1.current, r.current / 2, 1e-6);
  near(w2.current, r.current / 2, 1e-6);
});

test('short circuits: wire across the battery, and ammeter in parallel', () => {
  const battery = () => put('battery', { voltage: 9, internal: 1.5 }, [0, 0], [8, 0]);
  assert.equal(simulate(bench, [battery(), wire([0, 0], [8, 0])]).result.status, 'short');

  const { result } = simulate(paper, [put('battery', { voltage: 9 }, [0, 0], [4, 0]), put('ammeter', {}, [0, 0], [4, 0])]);
  assert.equal(result.status, 'short');
  assert.ok(result.logs.some(l => /em série/.test(l.text)));
});

test('two separate circuits and an isolated battery are all solvable', () => {
  const lamp = (x) => [put('battery', { voltage: 9 }, [x, 0], [x, 4]), put('lamp', {}, [x + 4, 0], [x + 4, 4]), wire([x, 0], [x + 4, 0]), wire([x, 4], [x + 4, 4])];
  const { get } = simulate(paper, [...lamp(0), ...lamp(20), put('battery', { voltage: 5 }, [50, 0], [50, 4])]);
  near(get('L1').voltageDrop, 9, 1e-3);
  near(get('L2').voltageDrop, 9, 1e-3);
});

test('a lamp far above its rating burns and opens the circuit', () => {
  const lamp = put('lamp', {}, [0, 0], [4, 0]);
  const { result } = simulate(bench, [put('battery', { voltage: 24 }, [0, 0], [4, 0]), lamp]);
  assert.ok(lamp.isBurnt);
  near(result.totalCurrent, 0, 1e-3);
});

test('placement: joins an existing leg, or centers on an empty point', () => {
  const r = put('resistor', {}, [0, 0], [6, 0]);
  assert.deepEqual(planFreePlacement(bench, [r], 'led', bench.getPin('p:6:0')).pinIds, ['p:6:0', 'p:10:0']);
  assert.deepEqual(planFreePlacement(bench, [r], 'led', bench.getPin('p:20:5')).pinIds, ['p:18:5', 'p:22:5']);
  // The free side is chosen: on the left leg, the part points left
  assert.deepEqual(planFreePlacement(bench, [r], 'led', bench.getPin('p:0:0')).pinIds, ['p:0:0', 'p:-4:0']);
  const s = put('resistor', {}, [0, 0], [4, 0]);
  assert.ok(planFreePlacement(paper, [s], 'lamp', paper.getPin('p:2:0')).error); // same points on paper
});

test('moving: magnet to a nearby leg, wires follow, four turns return to the start', () => {
  const led = put('led', {}, [20, 10], [24, 10]);
  const resistor = put('resistor', {}, [0, 0], [6, 0]);
  const w = wire([24, 10], [30, 10]);
  const all = [led, resistor, w];
  const followers = findFollowers(all, led);
  // Anode lands about one cell away from the resistor leg
  assert.ok(moveFree(bench, all, led, holes(led), followers, -13 * 18, -9 * 18));
  assert.deepEqual(holes(led), ['p:6:0', 'p:10:0']);
  assert.deepEqual(holes(w), ['p:10:0', 'p:30:10']);

  const before = holes(resistor);
  for (let i = 0; i < 4; i++) assert.ok(rotateFree(bench, [resistor], resistor));
  assert.deepEqual(holes(resistor), before);
});

test('wire corner avoids running over the part it leaves from', () => {
  const r = put('resistor', {}, [0, 0], [4, 0]);
  assert.equal(chooseBend(paper, [r], 'p:0:0', 'p:8:5'), 'v');
});

test('schematic: a wire following a moved part is routed around it', () => {
  const r = put('resistor', {}, [8, 2], [8, 6]);
  const w = wire([13, 6], [8, 6]);
  const all = [r, w];
  assert.ok(moveFree(paper, all, r, holes(r), findFollowers(all, r), 0, 3 * 18));
  assert.deepEqual(holes(w), ['p:13:6', 'p:8:9']);
  assert.equal(w.bend, 'v'); // down first, instead of over the resistor

  // A corner that crosses nothing is kept, along with whatever is joined to it
  const top = wire([6, 0], [8, 2]);
  const branch = wire([13, 2], [8, 1]);
  const r2 = put('resistor', {}, [8, 2], [8, 6]);
  const list = [r2, top, branch];
  moveFree(paper, list, r2, holes(r2), findFollowers(list, r2), 0, 3 * 18);
  assert.equal(top.bend, 'h');
});

test('guide and calculations', () => {
  const { sim } = preset(bench, BENCH_CIRCUITS, 'bench_led');
  const steps = buildBenchSteps(bench, sim.components, 'dica');
  assert.ok(steps.some(s => /R1.*com.*D1/.test(s)), steps.join('\n'));
  assert.ok(!steps.some(s => /soltos/.test(s)));

  const series = preset(paper, SCHEMATIC_CIRCUITS, 'schematic_series');
  const { table, equivalent } = buildCalculations(series.sim.components);
  assert.deepEqual(table.map(r => r.label), ['B1', 'R1', 'R2', 'R3']);
  assert.match(equivalent, /600 Ω/);
});

test('SI formatting', () => {
  assert.equal(formatSI(0.9999, 'A'), '1 A');
  assert.equal(formatSI(0.0147, 'A'), '14,7 mA');
  assert.equal(formatSI(-0.0000053, 'A'), '-5,3 µA');
  assert.equal(formatSI(0, 'V'), '0 V');
  assert.equal(formatSI(1234, 'Ω'), '1,23 kΩ');
});
