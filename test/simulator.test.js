import test from 'node:test';
import assert from 'node:assert/strict';
import { BreadboardModel } from '../engine/breadboard.js';
import { CircuitSimulator } from '../engine/simulator.js';
import { SAMPLE_CIRCUITS } from '../engine/circuits.js';
import {
  PowerModuleComponent, ResistorComponent, LedComponent, WireComponent,
  PotentiometerComponent, BuzzerComponent, TransistorNpnComponent
} from '../engine/components.js';

const board = new BreadboardModel();
const near = (actual, expected, tol) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} should be ${expected} ± ${tol}`);

function at(comp, ...pinIds) {
  pinIds.forEach((id, i) => comp.setPinConnection(i, id));
  return comp;
}
function simulate(components) {
  const sim = new CircuitSimulator(board, null);
  return { sim, result: sim.step(components) };
}
function preset(id) {
  const components = SAMPLE_CIRCUITS.find(c => c.id === id).load();
  return { components, get: type => components.find(c => c.type === type) };
}
const hasLog = (result, pattern) => result.logs.some(l => pattern.test(l.text));

test('preset 1: LED on at the expected current, no alerts', () => {
  const { components, get } = preset('led_resistor');
  const { sim, result } = simulate(components);
  near(get('led').current * 1000, 13.7, 0.5); // (5 - 1.9) / 220, plus internal resistance
  assert.ok(get('led').brightness > 0.5);
  near(result.totalCurrent, get('led').current * 1000, 0.01);
  near(sim.measureVoltage('a15'), 1.9, 0.1); // LED anode
  assert.deepEqual(result.logs, []);
});

test('preset 2: LED follows the button', () => {
  const { components, get } = preset('button_led');
  simulate(components);
  assert.equal(get('led').brightness, 0);
  get('button').isPressed = true;
  simulate(components);
  assert.ok(get('led').brightness > 0.4);
});

test('preset 3: turning the pot up makes the LED brighter', () => {
  const { components, get } = preset('potentiometer_dimmer');
  const levels = [0, 0.25, 0.5, 0.75, 1].map(ratio => {
    get('potentiometer').setRatio(ratio);
    simulate(components);
    return get('led').brightness;
  });
  levels.reduce((prev, cur) => { assert.ok(cur > prev, `${levels}`); return cur; });
  assert.ok(!get('led').isBurnt);
});

test('preset 4: buzzer follows the button', () => {
  const { components, get } = preset('buzzer_alarm');
  simulate(components);
  assert.equal(get('buzzer').isActive, false);
  get('button').isPressed = true;
  simulate(components);
  assert.equal(get('buzzer').isActive, true);
});

test('preset 5: LED is off in the light and on in the dark', () => {
  const { components, get } = preset('ldr_transistor');
  simulate(components);
  assert.equal(get('led').brightness, 0);
  get('ldr').setLightLevel(0.1);
  const { result } = simulate(components);
  assert.ok(get('led').brightness > 0.6);
  assert.ok(get('transistor_npn').isConducting);
  assert.deepEqual(result.logs, []);
});

test('LED without resistor burns, stays burnt and opens the circuit', () => {
  const led = at(new LedComponent('red'), 'TP_PLUS_10', 'TP_MINUS_10');
  const components = [new PowerModuleComponent(), led];
  const { result } = simulate(components);
  assert.ok(led.isBurnt);
  assert.equal(result.totalCurrent, 0);
  assert.ok(hasLog(result, /QUEIMOU/));
  assert.ok(hasLog(simulate(components).result, /QUEIMOU/));
});

test('reversed LED does not light and is reported', () => {
  const { components, get } = preset('led_resistor');
  at(get('led'), 'e16', 'e15');
  const { result } = simulate(components);
  assert.equal(get('led').brightness, 0);
  assert.ok(hasLog(result, /invertido/));
});

test('series and parallel LEDs share voltage and current', () => {
  const [a, b] = [at(new LedComponent('red'), 'a20', 'a21'), at(new LedComponent('red'), 'b21', 'b22')];
  const r = at(new ResistorComponent(100), 'TP_PLUS_19', 'c20');
  const gnd = at(new WireComponent(), 'c22', 'TP_MINUS_22');
  simulate([new PowerModuleComponent(), r, a, b, gnd]);
  near(a.current, b.current, 1e-7);
  near(a.current * 1000, 11, 1.5); // (5 - 2*1.9) / 100
});

test('pot as voltage divider is measurable at the wiper', () => {
  const pot = at(new PotentiometerComponent(10000), 'e10', 'e11', 'e12');
  pot.setRatio(0.25);
  const { sim } = simulate([
    new PowerModuleComponent(), pot,
    at(new WireComponent(), 'TP_PLUS_10', 'a10'), at(new WireComponent(), 'TP_MINUS_12', 'a12')
  ]);
  near(sim.measureVoltage('a11'), 3.75, 1e-3);
  near(sim.measureVoltage('a11', 'a10'), -1.25, 1e-3);
});

test('transistor amplifies the base current by hFE in the active region', () => {
  const q = at(new TransistorNpnComponent(), 'e20', 'e21', 'e22');
  simulate([
    new PowerModuleComponent(), q,
    at(new ResistorComponent(100000), 'TP_PLUS_21', 'a21'),
    at(new ResistorComponent(220), 'TP_PLUS_19', 'a20'),
    at(new WireComponent(), 'a22', 'TP_MINUS_22')
  ]);
  near(q.baseCurrent * 1e6, 43, 1); // (5 - 0.7) / 100k
  near(q.current / q.baseCurrent, 150, 1);
});

test('short circuit and overload', () => {
  const short = simulate([new PowerModuleComponent(), at(new WireComponent(), 'TP_PLUS_10', 'TP_MINUS_10')]).result;
  assert.ok(short.isShortCircuit);

  const heavy = simulate([new PowerModuleComponent(), at(new ResistorComponent(1), 'TP_PLUS_10', 'TP_MINUS_10')]).result;
  assert.ok(heavy.isOverload && !heavy.isShortCircuit);
  assert.ok(hasLog(heavy, /superaquecer/));
});

test('joined positive rails: fine at the same voltage, conflict at different ones', () => {
  const supply = new PowerModuleComponent();
  const link = at(new WireComponent(), 'TP_PLUS_10', 'BP_PLUS_10');
  assert.ok(!simulate([supply, link]).result.isShortCircuit);
  supply.voltageBottom = 3.3;
  assert.ok(simulate([supply, link]).result.isShortCircuit);
});

test('component with both legs in the same column is reported', () => {
  const { result } = simulate([new PowerModuleComponent(), at(new ResistorComponent(220), 'a10', 'c10')]);
  assert.ok(hasLog(result, /mesma coluna/));
});

test('reversed buzzer stays silent; power off zeroes everything', () => {
  const buzzer = at(new BuzzerComponent(), 'TP_MINUS_10', 'TP_PLUS_10');
  const supply = new PowerModuleComponent();
  const { result } = simulate([supply, buzzer]);
  assert.equal(buzzer.isActive, false);
  assert.ok(hasLog(result, /invertido/));

  const { components, get } = preset('led_resistor');
  simulate(components);
  get('power_module').togglePower();
  const off = simulate(components);
  assert.equal(get('led').brightness, 0);
  assert.equal(off.sim.measureVoltage('a10'), 0);
});
