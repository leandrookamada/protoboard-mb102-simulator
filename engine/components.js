/**
 * Component models: pins, electrical parameters, simulated state and
 * animation state. Drawing lives in physical.js and symbols.js.
 */

import { distanceToPath, routeWire } from './geometry.js';
import { ease } from './effects.js';

// Resistor standard color codes (4-band)
export const RESISTOR_COLORS = [
  { color: '#000000', name: 'Preto' },
  { color: '#8B4513', name: 'Marrom' },
  { color: '#FF0000', name: 'Vermelho' },
  { color: '#FFA500', name: 'Laranja' },
  { color: '#FFFF00', name: 'Amarelo' },
  { color: '#008000', name: 'Verde' },
  { color: '#0000FF', name: 'Azul' },
  { color: '#EE82EE', name: 'Violeta' },
  { color: '#808080', name: 'Cinza' },
  { color: '#FFFFFF', name: 'Branco' }
];

const GOLD_BAND = { color: '#D4AF37', name: 'Dourado' }; // x0.1 multiplier / 5% tolerance

/** The 4 bands of a resistor, as { color, name }. */
export function getResistorBands(resistanceOhms) {
  const digits = Math.max(1, Math.round(resistanceOhms)).toString();
  const multExp = digits.length - 2;
  return [
    RESISTOR_COLORS[Number(digits[0])],
    RESISTOR_COLORS[Number(digits[1] ?? 0)],
    multExp < 0 ? GOLD_BAND : RESISTOR_COLORS[multExp],
    GOLD_BAND
  ];
}

export function formatResistance(ohms) {
  const scaled = (value, unit) => `${Number(value.toFixed(2))}${unit}`.replace('.', ',');
  if (ohms >= 1e6) return scaled(ohms / 1e6, 'MΩ');
  if (ohms >= 1e3) return scaled(ohms / 1e3, 'kΩ');
  return scaled(ohms, 'Ω');
}

/** Three significant digits with SI prefix, e.g. 0.09 A -> "90 mA". */
export function formatSI(value, unit) {
  const rounded = Number(value.toPrecision(3));
  const abs = Math.abs(rounded);
  if (abs < 1e-7) return `0 ${unit}`;
  const [scale, prefix] = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ']].find(([s]) => abs >= s) ?? [1e-6, 'µ'];
  return `${Number((rounded / scale).toPrecision(3))} ${prefix}${unit}`.replace('.', ',');
}

export const LED_COLORS = {
  red: { name: 'Vermelho', hex: '#ef4444', vf: 1.9, maxCurrent: 0.03 },
  green: { name: 'Verde', hex: '#22c55e', vf: 2.1, maxCurrent: 0.03 },
  blue: { name: 'Azul', hex: '#3b82f6', vf: 3.0, maxCurrent: 0.03 },
  yellow: { name: 'Amarelo', hex: '#eab308', vf: 2.0, maxCurrent: 0.03 },
  white: { name: 'Branco', hex: '#f8fafc', vf: 3.0, maxCurrent: 0.03 }
};

export const WIRE_COLORS = [
  { name: 'Vermelho (+5V)', hex: '#ef4444' },
  { name: 'Preto (GND)', hex: '#18181b' },
  { name: 'Azul', hex: '#3b82f6' },
  { name: 'Verde', hex: '#22c55e' },
  { name: 'Amarelo', hex: '#eab308' },
  { name: 'Laranja', hex: '#f97316' },
  { name: 'Branco', hex: '#f8fafc' }
];

let componentIdCounter = 1;

export class Component {
  /** @param {[string, string][]} pins [id, display name] of each leg */
  constructor(type, name, pins) {
    this.id = `comp_${type}_${componentIdCounter++}`;
    this.type = type;
    this.name = name;
    this.label = null; // short reference such as "R1", used outside the breadboard
    this.pins = pins.map(([id, pinName]) => ({ id, name: pinName, pinId: null }));
    this.legCurrents = pins.map(() => 0); // A, entering the component at each leg
    this.bow = 0; // sideways offset of the body, when another component shares both points
    this.anim = {}; // eased values used only for drawing
  }

  get displayName() {
    return this.label ? `${this.name} (${this.label})` : this.name;
  }

  setPinConnection(pinIndex, pinId) {
    this.pins[pinIndex].pinId = pinId;
  }

  /** Where the legs are drawn: follows the real holes smoothly. */
  legs(surface) {
    return this.anim.legs ?? this.pins.map(p => surface.getPin(p.pinId));
  }

  animate(dt, surface) {
    const targets = this.pins.map(p => surface.getPin(p.pinId));
    const current = this.anim.legs ?? targets;
    this.anim.legs = targets.map((t, i) => ({
      x: ease(current[i].x, t.x, dt, 22),
      y: ease(current[i].y, t.y, dt, 22)
    }));
    this.approach('appear', 1, dt, 9, 0);
    this.approach('lift', this.isDragging ? 1 : 0, dt, 14, 0);
    this.animateState(dt);
  }

  /** Eases this.anim[key] towards target. */
  approach(key, target, dt, rate = 12, initial = target) {
    this.anim[key] = ease(this.anim[key] ?? initial, target, dt, rate);
  }

  animateState() {}

  /** Center of the body. */
  center(surface) {
    const legs = this.legs(surface);
    const xs = legs.map(p => p.x);
    const ys = legs.map(p => p.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }

  /** Lines from one leg to another through the body: one per leg pair, or leg-to-center. */
  getPaths(surface) {
    const center = this.center(surface);
    return this.legs(surface).map(leg => [leg, center]);
  }

  /** Distance from a point of the surface to the component. */
  distanceTo(surface, x, y) {
    const center = this.center(surface);
    const body = Math.max(0, Math.hypot(x - center.x, y - center.y) - this.bodyRadius * surface.bodyScale);
    return Math.min(body, ...this.getPaths(surface).map(path => distanceToPath(x, y, path)));
  }

  get bodyRadius() {
    return 9;
  }

  /** Animated current: [{ path, current }], positive from the first point to the last. */
  getFlows(surface) {
    return this.getPaths(surface).map((path, i) => ({ path, current: this.legCurrents[i] }));
  }
}

/** Anything with two terminals and a body in the middle. */
export class TwoLegComponent extends Component {
  /** Body position and orientation. `bow` moves the body aside, bending the legs. */
  layout(surface) {
    const [a, b] = this.legs(surface);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const center = {
      x: (a.x + b.x) / 2 - Math.sin(angle) * this.bow,
      y: (a.y + b.y) / 2 + Math.cos(angle) * this.bow
    };
    return { a, b, angle, dist, center };
  }

  center(surface) {
    return this.layout(surface).center;
  }

  getPaths(surface) {
    const { a, b, angle, dist, center } = this.layout(surface);
    if (!this.bow) return [[a, b]];
    const half = Math.min(dist / 2, 26);
    const end = dir => ({ x: center.x + Math.cos(angle) * half * dir, y: center.y + Math.sin(angle) * half * dir });
    return [[a, end(-1), end(1), b]];
  }
}

const TWO_TERMINALS = [['p1', 'Terminal 1'], ['p2', 'Terminal 2']];
const POLARIZED = [['pos', 'Positivo (+)'], ['neg', 'Negativo (-)']];

// ----------------------------------------------------
// SOURCES
// ----------------------------------------------------
export class PowerModuleComponent extends Component {
  constructor() {
    super('power_module', 'Módulo de Alimentação MB-102', [
      ['tp_plus', 'Top VCC (+)'], ['tp_minus', 'Top GND (-)'],
      ['bp_plus', 'Bottom VCC (+)'], ['bp_minus', 'Bottom GND (-)']
    ]);
    ['TP_PLUS_3', 'TP_MINUS_3', 'BP_PLUS_3', 'BP_MINUS_3'].forEach((id, i) => this.setPinConnection(i, id));
    this.voltageTop = 5.0;
    this.voltageBottom = 5.0;
    this.isOn = true;
    this.isShorted = false;
    this.isOverloaded = false;
  }

  togglePower() {
    this.isOn = !this.isOn;
  }

  animateState(dt) {
    this.approach('power', this.isOn ? 1 : 0, dt, 10);
  }

  /** PCB rectangle and on/off switch position, in board coordinates. */
  getBounds(breadboard) {
    const pTopPlus = breadboard.getPin(this.pins[0].pinId);
    const pBotMinus = breadboard.getPin(this.pins[3].pinId);
    const x = pTopPlus.x - 45;
    const y = pTopPlus.y - 28;
    return { x, y, w: 55, h: pBotMinus.y - pTopPlus.y + 45, switchX: x + 26, switchY: y + 90 };
  }

  center(breadboard) {
    const { switchX, switchY } = this.getBounds(breadboard);
    return { x: switchX, y: switchY };
  }

  distanceTo(breadboard, px, py) {
    const { x, y, w, h } = this.getBounds(breadboard);
    const inside = px >= x && px <= x + w && py >= y && py <= y + h;
    return inside ? 6 : Infinity; // legs and wires over the module are easier to grab
  }

  isOnSwitch(breadboard, px, py) {
    const { switchX, switchY } = this.getBounds(breadboard);
    return Math.hypot(px - switchX, py - switchY) <= 14;
  }

  getFlows() {
    return [];
  }
}

export class BatteryComponent extends TwoLegComponent {
  constructor(voltage = 9, internalResistance = 0.001) {
    super('battery', 'Bateria', POLARIZED);
    this.internalResistance = internalResistance; // the default is practically ideal
    this.isOn = true;
    this.isShorted = false;
    this.current = 0; // A, delivered to the circuit
    this.setVoltage(voltage);
  }

  setVoltage(volts) {
    this.voltage = volts;
    this.name = `Bateria ${String(volts).replace('.', ',')}V`;
  }

  get bodyRadius() {
    return 20;
  }
}

/** Zero-volt reference. Every ground on the drawing is the same node. */
export class GroundComponent extends Component {
  constructor() {
    super('ground', 'Terra (GND)', [['gnd', 'GND']]);
  }

  center(surface) {
    const [p] = this.legs(surface);
    return { x: p.x, y: p.y + 14 };
  }
}

// ----------------------------------------------------
// LOADS
// ----------------------------------------------------
export class ResistorComponent extends TwoLegComponent {
  constructor(resistance = 220) {
    super('resistor', '', TWO_TERMINALS);
    this.powerRating = 0.25; // 1/4W
    this.current = 0;
    this.voltageDrop = 0;
    this.setResistance(resistance);
  }

  setResistance(val) {
    this.resistance = Math.max(1, Math.round(val));
    this.name = `Resistor ${formatResistance(this.resistance)}`;
  }

  get power() {
    return this.voltageDrop * this.current;
  }

  animateState(dt) {
    this.approach('heat', Math.min(1.5, this.power / this.powerRating), dt, 2.5);
  }
}

export class LedComponent extends TwoLegComponent {
  constructor(color = 'red') {
    super('led', '', [['anode', 'Ânodo (+)'], ['cathode', 'Cátodo (-)']]);
    this.isBurnt = false;
    this.current = 0; // A
    this.brightness = 0; // 0 to 1
    this.setColor(color);
  }

  setColor(c) {
    if (!LED_COLORS[c]) return;
    this.color = c;
    this.name = `LED ${LED_COLORS[c].name}`;
  }

  animateState(dt) {
    this.approach('glow', this.brightness, dt, 14, 0);
  }
}

/** Incandescent lamp, treated as a fixed resistance as in school exercises. */
export class LampComponent extends TwoLegComponent {
  constructor(ratedVoltage = 9, ratedPower = 1) {
    super('lamp', 'Lâmpada', TWO_TERMINALS);
    this.ratedVoltage = ratedVoltage;
    this.ratedPower = ratedPower;
    this.isBurnt = false;
    this.current = 0;
    this.voltageDrop = 0;
    this.brightness = 0;
  }

  get resistance() {
    return this.ratedVoltage ** 2 / this.ratedPower;
  }

  get power() {
    return this.voltageDrop * this.current;
  }

  get bodyRadius() {
    return 14;
  }

  animateState(dt) {
    this.approach('glow', this.brightness, dt, 7, 0); // the filament takes a while to heat up
  }
}

export class BuzzerComponent extends TwoLegComponent {
  constructor() {
    super('buzzer', 'Buzzer Sonoro', POLARIZED);
    this.isActive = false;
    this.current = 0;
  }

  get bodyRadius() {
    return 12;
  }

  animateState(dt) {
    this.approach('sound', this.isActive ? 1 : 0, dt, 12, 0);
    this.anim.wave = ((this.anim.wave ?? 0) + dt * 1.4) % 1;
  }
}

// ----------------------------------------------------
// CONTROLS AND SENSORS
// ----------------------------------------------------

/** 4-leg tactile button: 1A-1B and 2A-2B are always connected, pressing joins both pairs. */
export class PushButtonComponent extends Component {
  constructor() {
    super('button', 'Botão Push-Button', [['p1', 'Pino 1A'], ['p2', 'Pino 1B'], ['p3', 'Pino 2A'], ['p4', 'Pino 2B']]);
    this.isPressed = false;
    this.momentary = true;
    this.linkCurrents = [0, 0, 0]; // 1A->1B, 2A->2B, 1A->2A
  }

  toggle() {
    this.isPressed = !this.isPressed;
  }

  get bodyRadius() {
    return 18;
  }

  animateState(dt) {
    this.approach('press', this.isPressed ? 1 : 0, dt, 30);
  }

  getFlows(surface) {
    const [a1, b1, a2, b2] = this.legs(surface);
    const [first, second, across] = this.linkCurrents;
    return [
      { path: [a1, b1], current: first },
      { path: [a2, b2], current: second },
      { path: [a1, a2], current: across }
    ];
  }
}

/** Two-terminal switch. `momentary` makes it a push-button. */
export class SwitchComponent extends TwoLegComponent {
  constructor(momentary = false) {
    super('switch', momentary ? 'Botão (push)' : 'Chave', TWO_TERMINALS);
    this.momentary = momentary;
    this.isPressed = false; // closed
    this.current = 0;
  }

  toggle() {
    this.isPressed = !this.isPressed;
  }

  get bodyRadius() {
    return 14;
  }

  animateState(dt) {
    this.approach('press', this.isPressed ? 1 : 0, dt, 18);
  }
}

export class PotentiometerComponent extends Component {
  constructor(totalResistance = 10000) {
    super('potentiometer', `Potenciômetro ${formatResistance(totalResistance)}`, [
      ['t1', 'Terminal 1'], ['wiper', 'Cursor Central (Wiper)'], ['t2', 'Terminal 2']
    ]);
    this.totalResistance = totalResistance;
    this.ratio = 0.5; // 0.0 to 1.0 (wiper position)
  }

  setRatio(val) {
    this.ratio = Math.max(0, Math.min(1, val));
  }

  setTotalResistance(ohms) {
    this.totalResistance = Math.max(10, Math.round(ohms));
    this.name = `Potenciômetro ${formatResistance(this.totalResistance)}`;
  }

  getEffectiveResistance1() {
    return Math.max(1, this.totalResistance * this.ratio);
  }

  getEffectiveResistance2() {
    return Math.max(1, this.totalResistance * (1 - this.ratio));
  }

  center(surface) {
    const [t1, wiper, t2] = this.legs(surface);
    return surface.kind === 'schematic' ? { x: (t1.x + t2.x) / 2, y: (t1.y + t2.y) / 2 } : wiper;
  }

  get bodyRadius() {
    return 16;
  }

  animateState(dt) {
    this.approach('knob', this.ratio, dt, 14);
  }
}

export class LdrComponent extends TwoLegComponent {
  constructor() {
    super('ldr', 'Sensor LDR', TWO_TERMINALS);
    this.current = 0;
    this.lightLevel = 0.5; // 0.0 (total darkness) to 1.0 (bright light)
  }

  setLightLevel(val) {
    this.lightLevel = Math.max(0, Math.min(1, val));
  }

  // Dark ~ 1MΩ, Bright ~ 100Ω, exponential response to light
  getResistance() {
    return Math.round(1e6 * Math.pow(1e-4, this.lightLevel));
  }

  animateState(dt) {
    this.approach('light', this.lightLevel, dt, 8);
    this.anim.ray = ((this.anim.ray ?? 0) + dt * 0.7) % 1;
  }
}

export class TransistorNpnComponent extends Component {
  constructor() {
    super('transistor_npn', 'Transistor NPN (PN2222)', [['c', 'Coletor (C)'], ['b', 'Base (B)'], ['e', 'Emissor (E)']]);
    this.hfe = 150; // Current gain (beta)
    this.isConducting = false;
    this.current = 0; // collector, A
    this.baseCurrent = 0;
  }

  center(surface) {
    return surface.kind === 'schematic' ? super.center(surface) : this.legs(surface)[1];
  }

  get bodyRadius() {
    return 11;
  }

  animateState(dt) {
    this.approach('on', this.isConducting ? 1 : 0, dt, 10);
  }
}

// ----------------------------------------------------
// METERS
// ----------------------------------------------------
class MeterComponent extends TwoLegComponent {
  constructor(type, name, unit, resistance) {
    super(type, name, POLARIZED);
    this.unit = unit;
    this.resistance = resistance;
    this.reading = 0;
  }

  get bodyRadius() {
    return 16;
  }

  animateState(dt) {
    this.approach('reading', this.reading, dt, 10, 0);
  }

  formatReading() {
    const shown = this.anim.reading ?? this.reading;
    // Show the exact value once the easing is visually done
    const close = Math.abs(shown - this.reading) <= Math.abs(this.reading) * 0.005 + 1e-6;
    return formatSI(close ? this.reading : shown, this.unit);
  }
}

export class AmmeterComponent extends MeterComponent {
  constructor() {
    super('ammeter', 'Amperímetro', 'A', 0.001);
  }
}

export class VoltmeterComponent extends MeterComponent {
  constructor() {
    super('voltmeter', 'Voltímetro', 'V', 1e7);
  }
}

// ----------------------------------------------------
// WIRE
// ----------------------------------------------------
export class WireComponent extends TwoLegComponent {
  constructor(color = '#ef4444') {
    super('wire', 'Fio Jumper', [['start', 'Ponta 1'], ['end', 'Ponta 2']]);
    this.color = color;
    this.bend = 'h'; // schematic only: which way it leaves the first point
    this.current = 0; // largest current along the wire
    this.segments = []; // { from, to, current } between consecutive connections
  }

  getPaths(surface) {
    const [a, b] = this.legs(surface);
    if (surface.kind === 'schematic') return [routeWire(a, b, this.bend)];

    const ctrl = this.getControlPoint(a, b);
    return [Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      const u = 1 - t;
      return {
        x: u * u * a.x + 2 * u * t * ctrl.x + t * t * b.x,
        y: u * u * a.y + 2 * u * t * ctrl.y + t * t * b.y
      };
    })];
  }

  getControlPoint(p1, p2) {
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 - Math.min(35, dist * 0.25) };
  }

  distanceTo(surface, x, y) {
    return distanceToPath(x, y, this.getPaths(surface)[0]);
  }

  getFlows(surface) {
    return surface.wireFlows(this);
  }
}

// ----------------------------------------------------
// FACTORY AND LABELS
// ----------------------------------------------------
export function createComponent(type, { val, color, voltage, internal, momentary } = {}) {
  switch (type) {
    case 'power_module': return new PowerModuleComponent();
    case 'battery': return new BatteryComponent(Number(voltage) || 9, internal === undefined ? undefined : Number(internal));
    case 'ground': return new GroundComponent();
    case 'resistor': return new ResistorComponent(Number(val) || 220);
    case 'led': return new LedComponent(color || 'red');
    case 'lamp': return new LampComponent();
    case 'buzzer': return new BuzzerComponent();
    case 'button': return new PushButtonComponent();
    case 'switch': return new SwitchComponent(Boolean(momentary));
    case 'potentiometer': return new PotentiometerComponent(Number(val) || 10000);
    case 'ldr': return new LdrComponent();
    case 'transistor_npn': return new TransistorNpnComponent();
    case 'ammeter': return new AmmeterComponent();
    case 'voltmeter': return new VoltmeterComponent();
    case 'wire': return new WireComponent(color);
    default: throw new Error(`Componente desconhecido: ${type}`);
  }
}

const LABEL_PREFIX = {
  battery: 'B', resistor: 'R', led: 'D', lamp: 'L', buzzer: 'BZ', button: 'S', switch: 'S',
  potentiometer: 'P', ldr: 'LDR', transistor_npn: 'Q', ammeter: 'A', voltmeter: 'V'
};

/** Gives R1, R2, L1... to the components that still have no label. */
export function assignLabels(components) {
  const used = new Set(components.map(c => c.label));
  for (const c of components) {
    const prefix = LABEL_PREFIX[c.type];
    if (c.label || !prefix) continue;
    let n = 1;
    while (used.has(prefix + n)) n++;
    c.label = prefix + n;
    used.add(c.label);
  }
}
