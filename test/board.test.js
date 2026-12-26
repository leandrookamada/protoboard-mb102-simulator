import test from 'node:test';
import assert from 'node:assert/strict';
import { BreadboardModel } from '../engine/breadboard.js';
import { SAMPLE_CIRCUITS } from '../engine/circuits.js';
import { LedComponent, PushButtonComponent, ResistorComponent, getResistorBands, formatResistance } from '../engine/components.js';
import { planPlacement, moveComponent, moveLeg, flipComponent } from '../engine/placement.js';
import { buildAssemblySteps } from '../engine/guide.js';

const board = new BreadboardModel();

test('the board has 830 holes', () => {
  assert.equal(board.pins.size, 830);
  assert.equal(board.getGroupPins('TOP_PLUS').size, 50);
});

test('presets only use existing holes, one leg per hole', () => {
  for (const { id, load } of SAMPLE_CIRCUITS) {
    const holes = load().flatMap(c => c.pins.map(p => p.pinId));
    holes.forEach(h => assert.ok(board.getPin(h), `${id}: hole ${h} does not exist`));
    assert.equal(new Set(holes).size, holes.length, `${id}: two legs in the same hole`);
  }
});

test('assembly guide covers every component of every preset', () => {
  for (const { load, tip } of SAMPLE_CIRCUITS) {
    const components = load();
    const steps = buildAssemblySteps(board, components, tip);
    assert.equal(steps.length, components.length - 1 + 2 + 1); // non-supply + supply/turn on + tip
    assert.ok(steps.every(s => !/undefined|null|livre/.test(s)), steps.join('\n'));
  }
  assert.deepEqual(buildAssemblySteps(board, []), []);
});

test('placement near the edge fits on the board; occupied holes are refused', () => {
  assert.deepEqual(planPlacement(board, [], 'led', board.getPin('e63')).pinIds, ['e62', 'e63']);
  assert.deepEqual(planPlacement(board, [], 'button', board.getPin('a10')).pinIds, ['e10', 'f10', 'e12', 'f12']);
  assert.ok(planPlacement(board, [], 'transistor_npn', board.getPin('TP_PLUS_10')).error);

  const led = new LedComponent('red');
  led.pins[0].pinId = 'e15'; led.pins[1].pinId = 'e16';
  assert.ok(planPlacement(board, [led], 'resistor', board.getPin('e10')).error); // would end at e15
});

test('moving and flipping', () => {
  const button = new PushButtonComponent();
  ['e10', 'f10', 'e12', 'f12'].forEach((id, i) => button.setPinConnection(i, id));
  const holes = c => c.pins.map(p => p.pinId);
  const origin = holes(button);

  assert.ok(moveComponent(board, [button], button, origin, board.pitch * 3, 0));
  assert.deepEqual(holes(button), ['e13', 'f13', 'e15', 'f15']);
  assert.ok(!moveComponent(board, [button], button, origin, 0, board.pitch)); // can't leave the trench
  assert.deepEqual(holes(button), ['e13', 'f13', 'e15', 'f15']);

  const r = new ResistorComponent(220);
  r.pins[0].pinId = 'a1'; r.pins[1].pinId = 'a6';
  assert.ok(!moveLeg([button, r], r, 1, 'e13')); // taken
  assert.ok(!moveLeg([button, r], r, 1, 'a1')); // its own other leg
  assert.ok(moveLeg([button, r], r, 1, 'TP_PLUS_9'));
  flipComponent(r);
  assert.deepEqual(holes(r), ['TP_PLUS_9', 'a1']);
});

test('resistor bands and values', () => {
  const names = ohms => getResistorBands(ohms).map(b => b.name).join(' ');
  assert.equal(names(220), 'Vermelho Vermelho Marrom Dourado');
  assert.equal(names(10000), 'Marrom Preto Laranja Dourado');
  assert.equal(names(5), 'Verde Preto Dourado Dourado');
  assert.equal(formatResistance(4700), '4,7kΩ');
  assert.equal(formatResistance(1000), '1kΩ');
});
