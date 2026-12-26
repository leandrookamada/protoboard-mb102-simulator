/**
 * Circuit simulation: turns the components on a surface (breadboard, bench or
 * schematic) into an electrical network, solves it, writes the results back to
 * the components and produces the diagnostics.
 */

import { LED_COLORS } from './components.js';
import { solveDC, solveLinear, diodeCurrent, npnTerminalCurrents } from './solver.js';

const SUPPLY_MAX_CURRENT = 0.7; // A, limit of the MB-102 module regulators
const BATTERY_MAX_SAG = 0.2; // losing more than this fraction of its voltage counts as a short
const LED_BURN_FACTOR = 2; // burns above 2x the maximum continuous current
const LAMP_BURN_FACTOR = 2; // burns above 2x the rated power

const LED_SERIES_R = 8; // Ω, internal resistance of a 5mm LED
const LED_NVT = 0.05; // V, exponential slope
const LED_VF_CURRENT = 0.01; // A, current at which LED_COLORS.vf is specified

const BUZZER_R = 140; // Ω, ~30mA at 5V
const BUZZER_MIN_VOLTAGE = 2.5;
const BUZZER_DIODE = { is: 1e-12, nvt: 0.03 }; // active buzzers only conduct in one direction

const NPN_BASE_R = 10; // Ω
const NPN_MODEL = { is: 1e-14, br: 4, vt: 0.02585 };
const NPN_MAX_COLLECTOR = 0.6; // A
const NPN_MAX_BASE = 0.1; // A

const OPEN_CIRCUIT_CURRENT = 1e-6; // A
const GND = 'GND'; // node shared by every ground symbol

const RESISTIVE = new Set(['resistor', 'ldr', 'lamp', 'ammeter', 'voltmeter']);
const CONDUCTORS = new Set(['wire', 'button', 'switch', 'ground', 'power_module']); // no element of their own

function resistanceOf(c) {
  return c.type === 'ldr' ? c.getResistance() : c.resistance;
}

/** Union-find over any kind of key. */
class NetMap {
  constructor() {
    this.parent = new Map();
  }

  find(key) {
    if (!this.parent.has(key)) this.parent.set(key, key);
    let root = key;
    while (this.parent.get(root) !== root) root = this.parent.get(root);
    this.parent.set(key, root);
    return root;
  }

  join(a, b) {
    this.parent.set(this.find(a), this.find(b));
  }
}

function ledDiodeModel(color) {
  const { vf } = LED_COLORS[color];
  const junctionV = vf - LED_VF_CURRENT * LED_SERIES_R;
  return { is: LED_VF_CURRENT / (Math.exp(junctionV / LED_NVT) - 1), nvt: LED_NVT };
}

export class CircuitSimulator {
  constructor(surface, audioEngine) {
    this.surface = surface;
    this.audioEngine = audioEngine;
    this.components = [];
    this.voltageOfGroup = () => 0;
  }

  /**
   * @returns {{
   *   status: 'ok' | 'off' | 'open' | 'short' | 'overload',
   *   isShortCircuit: boolean, isOverload: boolean,
   *   totalCurrent: number, totalPower: number, sourceCount: number,
   *   stripFlows: { key, path, current }[],
   *   logs: { level: 'info' | 'warn' | 'danger', text: string }[]
   * }} totals in mA and mW
   */
  step(components) {
    this.components = components;
    this.voltageOfGroup = () => 0;
    this.resetComponents(components);

    const result = this.analyze(components);

    if (this.audioEngine) {
      if (components.some(c => c.type === 'buzzer' && c.isActive)) {
        this.audioEngine.startBuzzer(2300, 0.15);
      } else {
        this.audioEngine.stopBuzzer();
      }
    }
    return result;
  }

  analyze(components) {
    const logs = [];
    const sources = components.filter(c => c.type === 'power_module' || c.type === 'battery');
    const module = sources.find(c => c.type === 'power_module' && c.isOn);
    const batteries = sources.filter(c => c.type === 'battery' && c.isOn);
    const result = {
      status: 'ok',
      isShortCircuit: false,
      isOverload: false,
      totalCurrent: 0,
      totalPower: 0,
      sourceCount: batteries.length + (module ? 1 : 0),
      stripFlows: [],
      logs
    };
    const short = (source, text) => {
      result.status = 'short';
      result.isShortCircuit = true;
      source.isShorted = true;
      logs.unshift({ level: 'danger', text });
    };

    const { nets, links } = this.buildNets(components);
    this.checkPlacement(components, nets, logs);

    if (result.sourceCount === 0) {
      result.status = 'off';
      logs.push({ level: 'info', text: sources.length ? 'Alimentação desligada.' : 'Sem fonte de energia: adicione uma.' });
      this.checkBurnt(components, logs);
      return result;
    }

    // Nets with imposed voltage
    const fixed = new Map();
    const imposed = components.some(c => c.type === 'ground') ? [[GND, 0]] : [];
    if (module) {
      imposed.push(['TOP_MINUS', 0], ['BOTTOM_MINUS', 0], ['TOP_PLUS', module.voltageTop], ['BOTTOM_PLUS', module.voltageBottom]);
    }
    for (const [group, volts] of imposed) {
      const net = nets.find(group);
      if (fixed.has(net) && fixed.get(net) !== volts) {
        const toGround = volts === 0 || fixed.get(net) === 0;
        short(module, toGround
          ? '⚠️ CURTO-CIRCUITO! O positivo da fonte está ligado diretamente ao GND.'
          : '⚠️ CURTO-CIRCUITO! Os dois barramentos positivos estão ligados entre si com tensões diferentes.');
        this.checkBurnt(components, logs);
        return result;
      }
      fixed.set(net, volts);
    }

    // Something that burns becomes an open circuit and changes everything else,
    // so solve again until nothing else burns.
    let solution;
    let burntNow;
    do {
      solution = this.solve(components, nets, fixed);
      burntNow = components.filter(c => this.isOverstressed(c, solution));
      burntNow.forEach(c => { c.isBurnt = true; });
    } while (burntNow.length > 0);

    const shorted = batteries.find(b => {
      const delivered = -solution.legs.get(b)[0];
      return delivered * b.internalResistance > b.voltage * BATTERY_MAX_SAG;
    });
    if (shorted) {
      const ammeter = components.find(c => c.type === 'ammeter' && Math.abs(solution.legs.get(c)[0]) > 10);
      short(shorted, `⚠️ CURTO-CIRCUITO! Os polos da ${shorted.displayName} estão ligados sem nenhuma resistência no caminho.`);
      if (ammeter) {
        logs.push({
          level: 'warn',
          text: `📏 ${ammeter.displayName}: o amperímetro tem resistência quase nula e deve ser ligado em série, nunca em paralelo com a fonte.`
        });
      }
      this.checkBurnt(components, logs);
      return result;
    }

    if (!solution.converged) {
      logs.push({ level: 'warn', text: 'A simulação não convergiu: os valores mostrados são aproximados.' });
    }

    this.voltageOfGroup = group => solution.voltageOfNet(nets.find(group));
    this.applySolution(components, solution, logs);
    this.applyLinkCurrents(components, links, nets, solution);
    if (this.surface.kind === 'breadboard') result.stripFlows = this.computeStripFlows(components);
    this.checkBurnt(components, logs);
    this.computeTotals(result, batteries, solution, logs);
    return result;
  }

  computeTotals(result, batteries, solution, logs) {
    // With several batteries, those in series carry the same current: report the largest one
    const delivered = batteries.map(b => Math.max(0, b.current));
    const current = Math.max(solution.supplyCurrent, ...delivered);
    const power = solution.supplyPower + batteries.reduce((sum, b) => sum + b.current * b.voltage, 0);
    result.totalCurrent = current * 1000;
    result.totalPower = Math.max(0, power) * 1000;

    if (solution.supplyCurrent > SUPPLY_MAX_CURRENT) {
      result.status = 'overload';
      result.isOverload = true;
      this.components.find(c => c.type === 'power_module').isOverloaded = true;
      logs.unshift({
        level: 'danger',
        text: `⚠️ SOBRECARGA! O circuito pede ${solution.supplyCurrent.toFixed(1)} A e o módulo MB-102 fornece no máximo 0,7 A.`
      });
    } else if (current < OPEN_CIRCUIT_CURRENT && this.components.some(c => !CONDUCTORS.has(c.type) && c.type !== 'battery')) {
      result.status = 'open';
      logs.push({ level: 'info', text: '⭕ Circuito aberto: não há caminho fechado para a corrente circular.' });
    }
  }

  isOverstressed(c, solution) {
    if (c.isBurnt) return false;
    if (c.type === 'led') return solution.legs.get(c)[0] > LED_COLORS[c.color].maxCurrent * LED_BURN_FACTOR;
    if (c.type === 'lamp') return solution.legs.get(c)[0] ** 2 * c.resistance > c.ratedPower * LAMP_BURN_FACTOR;
    return false;
  }

  groupOf(pinId) {
    return this.surface.getPin(pinId).group;
  }

  /** Joins everything linked by 0Ω: strips, rails, wires, grounds and closed contacts. */
  buildNets(components) {
    const nets = new NetMap();
    const links = [];
    const legPinIds = components.flatMap(c => c.pins.map(p => p.pinId));
    const link = (comp, slot, from, to, groupB = this.groupOf(to)) => {
      const a = this.groupOf(from);
      nets.join(a, groupB);
      links.push({ comp, slot, from, to, a, b: groupB, current: 0 });
    };

    for (const c of components) {
      const [p0, p1, p2, p3] = c.pins.map(p => p.pinId);
      if (c.type === 'wire') {
        const nodes = this.surface.wireNodes(c, legPinIds);
        for (let i = 0; i + 1 < nodes.length; i++) link(c, i, nodes[i], nodes[i + 1]);
      } else if (c.type === 'button') {
        link(c, 0, p0, p1);
        link(c, 1, p2, p3);
        if (c.isPressed) link(c, 2, p0, p2);
      } else if (c.type === 'switch') {
        if (c.isPressed) link(c, 0, p0, p1);
      } else if (c.type === 'ground') {
        link(c, 0, p0, null, GND);
      }
    }
    return { nets, links };
  }

  solve(components, nets, fixedNets) {
    const nodeOfNet = new Map();
    let nodeCount = 0;
    const node = (net) => {
      if (!nodeOfNet.has(net)) nodeOfNet.set(net, nodeCount++);
      return nodeOfNet.get(net);
    };

    const fixed = new Map();
    for (const [net, volts] of fixedNets) fixed.set(node(net), volts);

    const network = { fixed, resistors: [], sources: [], diodes: [], npns: [] };
    const elements = []; // { comp, nodes, legs(v) } with the current entering at each leg
    const islands = new NetMap(); // nodes that belong to the same circuit

    const addResistor = (a, b, r) => {
      network.resistors.push({ a, b, r });
      return v => (v[a] - v[b]) / r;
    };

    for (const c of components) {
      if (CONDUCTORS.has(c.type)) continue;
      const n = c.pins.map(p => node(nets.find(this.groupOf(p.pinId))));
      n.forEach(other => islands.join(n[0], other));
      const add = legs => elements.push({ comp: c, nodes: n, legs });
      const twoLegs = i => add((v) => { const x = i(v); return [x, -x]; });

      if (c.isBurnt) {
        add(() => [0, 0]);
      } else if (RESISTIVE.has(c.type)) {
        twoLegs(addResistor(n[0], n[1], resistanceOf(c)));
      } else if (c.type === 'battery') {
        if (!c.isOn) {
          add(() => [0, 0]);
          continue;
        }
        // Norton equivalent of the voltage source with its internal resistance
        const r = c.internalResistance;
        const through = addResistor(n[0], n[1], r);
        network.sources.push({ a: n[0], b: n[1], i: c.voltage / r });
        twoLegs(v => through(v) - c.voltage / r);
      } else if (c.type === 'potentiometer') {
        const i1 = addResistor(n[0], n[1], c.getEffectiveResistance1());
        const i2 = addResistor(n[1], n[2], c.getEffectiveResistance2());
        add(v => [i1(v), i2(v) - i1(v), -i2(v)]);
      } else if (c.type === 'led' || c.type === 'buzzer') {
        const isLed = c.type === 'led';
        const inner = nodeCount++;
        const diode = { a: inner, k: n[1], ...(isLed ? ledDiodeModel(c.color) : BUZZER_DIODE) };
        network.diodes.push(diode);
        addResistor(n[0], inner, isLed ? LED_SERIES_R : BUZZER_R);
        twoLegs(v => diodeCurrent(diode, v));
      } else if (c.type === 'transistor_npn') {
        const inner = nodeCount++;
        const q = { c: n[0], b: inner, e: n[2], bf: c.hfe, ...NPN_MODEL };
        network.npns.push(q);
        addResistor(n[1], inner, NPN_BASE_R);
        add((v) => {
          const { ic, ib } = npnTerminalCurrents(q, v);
          return [ic, ib, -(ic + ib)];
        });
      }
    }

    // A circuit without GND needs a reference: use the negative pole of its first battery
    const grounded = new Set([...fixed.keys()].map(n => islands.find(n)));
    for (const { comp, nodes } of elements) {
      if (comp.type !== 'battery' || grounded.has(islands.find(nodes[1]))) continue;
      grounded.add(islands.find(nodes[1]));
      fixed.set(nodes[1], 0);
    }

    const { voltages, converged } = solveDC({ nodeCount, ...network });

    const legs = new Map();
    const drops = new Map();
    let supplyCurrent = 0; // from the MB-102 module
    let supplyPower = 0;
    for (const el of elements) {
      const currents = el.legs(voltages);
      legs.set(el.comp, currents);
      drops.set(el.comp, voltages[el.nodes[0]] - voltages[el.nodes[1]]);
      el.nodes.forEach((n, i) => {
        const volts = fixed.get(n);
        if (!volts) return; // free node or GND
        supplyCurrent += currents[i];
        supplyPower += currents[i] * volts;
      });
    }

    return {
      converged,
      supplyCurrent: Math.max(0, supplyCurrent),
      supplyPower: Math.max(0, supplyPower),
      legs,
      drops,
      voltageOfNet: net => (nodeOfNet.has(net) ? voltages[nodeOfNet.get(net)] : 0)
    };
  }

  applySolution(components, { legs, drops }, logs) {
    const warn = text => logs.push({ level: 'warn', text });

    for (const c of components) {
      if (!legs.has(c)) continue;
      c.legCurrents = legs.get(c);
      const [main, base] = c.legCurrents;
      const drop = drops.get(c);

      if (c.type === 'resistor') {
        c.current = Math.abs(main);
        c.voltageDrop = Math.abs(drop);
        // On paper resistors have no power rating
        if (c.power > c.powerRating && this.surface.kind !== 'schematic') {
          warn(`🔥 ${c.displayName} dissipa ${c.power.toFixed(2)} W e vai superaquecer (limite: ${c.powerRating} W).`);
        }
      } else if (c.type === 'lamp') {
        c.current = Math.abs(main);
        c.voltageDrop = Math.abs(drop);
        const load = c.power / c.ratedPower;
        c.brightness = load < 0.02 ? 0 : Math.min(1, load ** 0.8);
        if (load > 1.3) warn(`⚠️ ${c.displayName} está acima da potência nominal e pode queimar.`);
      } else if (c.type === 'battery') {
        c.current = -main;
      } else if (c.type === 'ammeter') {
        c.reading = main;
      } else if (c.type === 'voltmeter') {
        c.reading = drop;
      } else if (c.type === 'ldr') {
        c.current = Math.abs(main);
      } else if (c.type === 'led') {
        const { maxCurrent } = LED_COLORS[c.color];
        c.current = Math.max(0, main);
        // Perceived brightness is not linear with current
        c.brightness = c.current < 5e-5 ? 0 : Math.min(1, Math.sqrt(c.current / 0.02));
        if (c.current > maxCurrent) {
          warn(`⚠️ ${c.displayName} está com ${(c.current * 1000).toFixed(0)} mA (máximo: ${maxCurrent * 1000} mA). Use um resistor maior.`);
        } else if (drop < -1.5) {
          warn(`🔄 ${c.displayName} está invertido: o ânodo (+) deve ficar do lado do positivo.`);
        }
      } else if (c.type === 'buzzer') {
        c.current = Math.max(0, main);
        c.isActive = drop >= BUZZER_MIN_VOLTAGE;
        if (drop < -1.5) warn(`🔄 ${c.displayName} está invertido: troque os pinos (+) e (-).`);
      } else if (c.type === 'transistor_npn') {
        c.current = main;
        c.baseCurrent = base;
        c.isConducting = main > 1e-4;
        if (base > NPN_MAX_BASE) warn(`⚠️ ${c.displayName}: corrente de base excessiva. Coloque um resistor (ex.: 1kΩ) na base.`);
        if (main > NPN_MAX_COLLECTOR) warn(`⚠️ ${c.displayName}: corrente de coletor acima de 600 mA.`);
      }
    }
  }

  /**
   * Current through each 0Ω link. Inside a net the voltage is the same everywhere, so
   * the split comes from giving all links the same tiny resistance and applying Kirchhoff.
   */
  applyLinkCurrents(components, links, nets, { legs }) {
    const demand = new Map(); // group -> current its components draw from it
    for (const [comp, currents] of legs) {
      comp.pins.forEach((p, i) => {
        const group = this.groupOf(p.pinId);
        demand.set(group, (demand.get(group) ?? 0) + currents[i]);
      });
    }

    const byNet = new Map();
    for (const l of links) {
      const net = nets.find(l.a);
      if (!byNet.has(net)) byNet.set(net, []);
      byNet.get(net).push(l);
    }

    const isSupply = group => ['TOP_PLUS', 'BOTTOM_PLUS', 'TOP_MINUS', 'BOTTOM_MINUS'].includes(group);
    for (const netLinks of byNet.values()) {
      const groups = [...new Set(netLinks.flatMap(l => [l.a, l.b]))];
      const index = new Map(groups.map((g, i) => [g, i]));
      // Rails fed by the same module output behave as one point
      const supplies = groups.filter(isSupply);
      const edges = netLinks.map(l => [index.get(l.a), index.get(l.b)])
        .concat(supplies.slice(1).map(g => [index.get(supplies[0]), index.get(g)]));

      const n = groups.length;
      const m = Array.from({ length: n }, () => new Float64Array(n));
      const rhs = Float64Array.from(groups, g => -(demand.get(g) ?? 0));
      for (const [a, b] of edges) {
        if (a === b) continue;
        m[a][a]++; m[b][b]++;
        m[a][b]--; m[b][a]--;
      }
      const ref = supplies.length ? index.get(supplies[0]) : 0;
      m[ref].fill(0);
      m[ref][ref] = 1;
      rhs[ref] = 0;
      const level = solveLinear(m, rhs);
      netLinks.forEach((l) => { l.current = level[index.get(l.a)] - level[index.get(l.b)]; });
    }

    for (const l of links) {
      const c = l.comp;
      if (c.type === 'wire') {
        c.segments.push({ from: l.from, to: l.to, current: l.current });
        c.current = Math.max(c.current, Math.abs(l.current));
        c.legCurrents = [c.segments[0].current, -l.current];
      } else if (c.type === 'button') {
        c.linkCurrents[l.slot] = l.current;
        const [first, second, across] = c.linkCurrents;
        c.legCurrents = [first + across, -first, second - across, -second];
      } else if (c.type === 'switch') {
        c.current = Math.abs(l.current);
        c.legCurrents = [l.current, -l.current];
      } else if (c.type === 'ground') {
        c.legCurrents = [l.current];
      }
    }
  }

  /** Current along the metal strips under the breadboard, between the holes in use. */
  computeStripFlows(components) {
    const byGroup = new Map();
    const module = components.find(c => c.type === 'power_module');
    for (const c of components) {
      if (c === module) continue;
      c.pins.forEach((p, i) => {
        const pin = this.surface.getPin(p.pinId);
        if (!byGroup.has(pin.group)) byGroup.set(pin.group, []);
        byGroup.get(pin.group).push({ pin, current: c.legCurrents[i] });
      });
    }
    // The module supplies whatever its rails deliver
    module?.pins.forEach((p) => {
      const pin = this.surface.getPin(p.pinId);
      const taps = byGroup.get(pin.group);
      if (module.isOn && taps) taps.push({ pin, current: -taps.reduce((sum, t) => sum + t.current, 0) });
    });

    const flows = [];
    for (const [group, taps] of byGroup) {
      taps.sort((a, b) => a.pin.x - b.pin.x || a.pin.y - b.pin.y);
      let passing = 0;
      for (let i = 0; i + 1 < taps.length; i++) {
        passing -= taps[i].current;
        if (Math.abs(passing) > OPEN_CIRCUIT_CURRENT) {
          flows.push({ key: `${group}:${i}`, path: [taps[i].pin, taps[i + 1].pin], current: passing });
        }
      }
    }
    return flows;
  }

  /** Mistakes that can be seen without solving the circuit. */
  checkPlacement(components, nets, logs) {
    const onBreadboard = this.surface.kind === 'breadboard';
    for (const c of components) {
      if (c.type === 'button' ? !onBreadboard : c.pins.length !== 2 || CONDUCTORS.has(c.type) || c.type === 'battery') continue;
      const a = this.groupOf(c.pins[0].pinId);
      const b = this.groupOf(c.pins[c.type === 'button' ? 2 : 1].pinId);
      if (onBreadboard && a === b) {
        logs.push({
          level: 'warn',
          text: `🔗 ${c.displayName} está com os terminais na mesma coluna/barramento: os furos já são ligados entre si e ele não tem efeito.`
        });
      } else if (!onBreadboard && nets.find(a) === nets.find(b)) {
        logs.push({ level: 'info', text: `🔗 ${c.displayName} está em curto: há um fio ligando seus dois terminais, e a corrente passa por ele.` });
      }
    }
  }

  checkBurnt(components, logs) {
    for (const c of components) {
      if (c.isBurnt) {
        const cause = c.type === 'lamp' ? 'excesso de potência' : 'excesso de corrente';
        logs.push({ level: 'danger', text: `💥 ${c.displayName} QUEIMOU por ${cause}. Corrija o circuito e troque a peça no Inspetor.` });
      }
    }
  }

  resetComponents(components) {
    for (const c of components) {
      c.legCurrents = c.pins.map(() => 0);
      for (const key of ['current', 'voltageDrop', 'brightness', 'baseCurrent', 'reading']) {
        if (key in c) c[key] = 0;
      }
      for (const key of ['isActive', 'isConducting', 'isShorted', 'isOverloaded']) {
        if (key in c) c[key] = false;
      }
      if (c.type === 'wire') c.segments = [];
      if (c.type === 'button') c.linkCurrents = [0, 0, 0];
    }
  }

  measureVoltage(pinIdA, pinIdB = null) {
    const voltageAt = id => this.voltageOfGroup(this.groupOf(this.surface.probePoint(id, this.components)));
    return voltageAt(pinIdA) - (pinIdB ? voltageAt(pinIdB) : 0); // without a second probe: relative to GND
  }
}
