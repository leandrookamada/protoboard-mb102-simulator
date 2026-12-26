/**
 * Circuit Simulation Engine for MB-102 Breadboard
 * Turns the components on the board into an electrical network, solves it,
 * writes the results back to the components and produces the diagnostics.
 */

import { LED_COLORS } from './components.js';
import { solveDC, diodeCurrent, npnTerminalCurrents } from './solver.js';

const SUPPLY_MAX_CURRENT = 0.7; // A, limit of the MB-102 module regulators
const LED_BURN_FACTOR = 2; // burns above 2x the maximum continuous current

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

const TWO_LEG_TYPES = ['resistor', 'led', 'ldr', 'buzzer'];

/** Union-find over breadboard groups (strips and rails). */
class NetMap {
  constructor() {
    this.parent = new Map();
  }

  find(group) {
    if (!this.parent.has(group)) this.parent.set(group, group);
    let root = group;
    while (this.parent.get(root) !== root) root = this.parent.get(root);
    this.parent.set(group, root);
    return root;
  }

  join(a, b) {
    this.parent.set(this.find(a), this.find(b));
  }
}

function ledDiodeModel(color) {
  const { vf } = LED_COLORS[color] || LED_COLORS.red;
  const junctionV = vf - LED_VF_CURRENT * LED_SERIES_R;
  return { is: LED_VF_CURRENT / (Math.exp(junctionV / LED_NVT) - 1), nvt: LED_NVT };
}

export class CircuitSimulator {
  constructor(breadboard, audioEngine) {
    this.breadboard = breadboard;
    this.audioEngine = audioEngine;
    this.nodeVoltages = new Map(); // pinId -> voltage (V)
  }

  step(components) {
    this.nodeVoltages.clear();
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
    const result = {
      isShortCircuit: false,
      isOverload: false,
      totalCurrent: 0, // mA
      totalPower: 0, // mW
      nodeVoltages: this.nodeVoltages,
      logs // { level: 'info' | 'warn' | 'danger', text }
    };

    this.checkPlacement(components, logs);

    const supply = components.find(c => c.type === 'power_module' && c.isOn);
    if (!supply) {
      logs.push({ level: 'info', text: 'Alimentação desligada.' });
      this.checkBurnt(components, logs);
      return result;
    }

    const nets = this.buildNets(components);
    const sources = new Map(); // net -> voltage
    const rails = [
      ['TOP_MINUS', 0],
      ['BOTTOM_MINUS', 0],
      ['TOP_PLUS', supply.voltageTop],
      ['BOTTOM_PLUS', supply.voltageBottom]
    ];
    for (const [rail, volts] of rails) {
      const net = nets.find(rail);
      if (sources.has(net) && sources.get(net) !== volts) {
        const toGround = volts === 0 || sources.get(net) === 0;
        result.isShortCircuit = true;
        logs.unshift({
          level: 'danger',
          text: toGround
            ? '⚠️ CURTO-CIRCUITO! O positivo da fonte está ligado diretamente ao GND.'
            : '⚠️ CURTO-CIRCUITO! Os dois barramentos positivos estão ligados entre si com tensões diferentes.'
        });
        this.checkBurnt(components, logs);
        return result;
      }
      sources.set(net, volts);
    }

    // A LED that burns becomes an open circuit and changes everything else,
    // so solve again until no other LED burns.
    let solution;
    let burntNow;
    do {
      solution = this.solve(components, nets, sources);
      burntNow = components.filter(c => {
        if (c.type !== 'led' || c.isBurnt) return false;
        const { maxCurrent } = LED_COLORS[c.color] || LED_COLORS.red;
        return solution.currents.get(c).main > maxCurrent * LED_BURN_FACTOR;
      });
      burntNow.forEach(led => { led.isBurnt = true; });
    } while (burntNow.length > 0);

    if (!solution.converged) {
      logs.push({ level: 'warn', text: 'A simulação não convergiu: os valores mostrados são aproximados.' });
    }

    this.applySolution(components, solution, logs);
    this.checkBurnt(components, logs);

    result.totalCurrent = solution.supplyCurrent * 1000;
    result.totalPower = solution.supplyPower * 1000;
    if (solution.supplyCurrent > SUPPLY_MAX_CURRENT) {
      result.isOverload = true;
      logs.unshift({
        level: 'danger',
        text: `⚠️ SOBRECARGA! O circuito pede ${solution.supplyCurrent.toFixed(1)} A e o módulo MB-102 fornece no máximo 0,7 A.`
      });
    }

    for (const [pinId, pin] of this.breadboard.pins) {
      this.nodeVoltages.set(pinId, solution.voltageOfNet(nets.find(pin.group)));
    }
    return result;
  }

  groupOf(pinRef) {
    return this.breadboard.getPin(pinRef.pinId)?.group ?? null;
  }

  /** Joins everything linked by 0Ω: strips, rails, jumpers and button contacts. */
  buildNets(components) {
    const nets = new NetMap();
    const join = (a, b) => {
      const ga = this.groupOf(a);
      const gb = this.groupOf(b);
      if (ga && gb) nets.join(ga, gb);
    };
    for (const c of components) {
      if (c.type === 'wire') {
        join(c.pins[0], c.pins[1]);
      } else if (c.type === 'button') {
        join(c.pins[0], c.pins[1]);
        join(c.pins[2], c.pins[3]);
        if (c.isPressed) join(c.pins[0], c.pins[2]);
      }
    }
    return nets;
  }

  solve(components, nets, sources) {
    const nodeOfNet = new Map();
    let nodeCount = 0;
    const node = (net) => {
      if (!nodeOfNet.has(net)) nodeOfNet.set(net, nodeCount++);
      return nodeOfNet.get(net);
    };

    const fixed = new Map();
    for (const [net, volts] of sources) fixed.set(node(net), volts);

    const network = { fixed, resistors: [], diodes: [], npns: [] };
    const readers = []; // after solving, each one returns [component, currents]
    const terminals = []; // { node, current(v) } current entering a component from a node

    const addResistor = (a, b, r) => {
      const el = { a, b, r };
      network.resistors.push(el);
      return (v) => (v[a] - v[b]) / r;
    };

    for (const c of components) {
      if (['wire', 'button', 'power_module'].includes(c.type)) continue;
      const groups = c.pins.map(p => this.groupOf(p));
      if (groups.some(g => !g)) continue;
      const n = groups.map(g => node(nets.find(g)));

      if (c.type === 'resistor' || c.type === 'ldr') {
        const i = addResistor(n[0], n[1], c.type === 'ldr' ? c.getResistance() : c.resistance);
        terminals.push({ node: n[0], current: i }, { node: n[1], current: v => -i(v) });
        readers.push(v => [c, { main: i(v), drop: v[n[0]] - v[n[1]] }]);
      } else if (c.type === 'potentiometer') {
        const i1 = addResistor(n[0], n[1], c.getEffectiveResistance1());
        const i2 = addResistor(n[1], n[2], c.getEffectiveResistance2());
        terminals.push(
          { node: n[0], current: i1 },
          { node: n[1], current: v => i2(v) - i1(v) },
          { node: n[2], current: v => -i2(v) }
        );
      } else if (c.type === 'led' || c.type === 'buzzer') {
        const isLed = c.type === 'led';
        if (isLed && c.isBurnt) {
          readers.push(v => [c, { main: 0, drop: v[n[0]] - v[n[1]] }]);
          continue;
        }
        const inner = nodeCount++;
        const diode = { a: inner, k: n[1], ...(isLed ? ledDiodeModel(c.color) : BUZZER_DIODE) };
        network.diodes.push(diode);
        addResistor(n[0], inner, isLed ? LED_SERIES_R : BUZZER_R);
        const i = v => diodeCurrent(diode, v);
        terminals.push({ node: n[0], current: i }, { node: n[1], current: v => -i(v) });
        readers.push(v => [c, { main: i(v), drop: v[n[0]] - v[n[1]] }]);
      } else if (c.type === 'transistor_npn') {
        const inner = nodeCount++;
        const q = { c: n[0], b: inner, e: n[2], bf: c.hfe, ...NPN_MODEL };
        network.npns.push(q);
        addResistor(n[1], inner, NPN_BASE_R);
        const at = v => npnTerminalCurrents(q, v);
        terminals.push(
          { node: n[0], current: v => at(v).ic },
          { node: n[1], current: v => at(v).ib },
          { node: n[2], current: v => -(at(v).ic + at(v).ib) }
        );
        readers.push(v => [c, { main: at(v).ic, base: at(v).ib }]);
      }
    }

    const { voltages, converged } = solveDC({ nodeCount, ...network });

    let supplyCurrent = 0;
    let supplyPower = 0;
    for (const t of terminals) {
      const volts = fixed.get(t.node);
      if (!volts) continue; // free node or GND
      const i = t.current(voltages);
      supplyCurrent += i;
      supplyPower += i * volts;
    }

    return {
      converged,
      supplyCurrent: Math.max(0, supplyCurrent),
      supplyPower: Math.max(0, supplyPower),
      currents: new Map(readers.map(read => read(voltages))),
      voltageOfNet: net => (nodeOfNet.has(net) ? voltages[nodeOfNet.get(net)] : 0)
    };
  }

  applySolution(components, { currents }, logs) {
    for (const c of components) {
      const r = currents.get(c);
      if (!r) continue;

      if (c.type === 'resistor') {
        c.current = Math.abs(r.main);
        c.voltageDrop = Math.abs(r.drop);
        const power = c.current * c.voltageDrop;
        if (power > c.powerRating) {
          logs.push({
            level: 'warn',
            text: `🔥 ${c.name} dissipa ${power.toFixed(2)} W e vai superaquecer (limite: ${c.powerRating} W).`
          });
        }
      } else if (c.type === 'ldr') {
        c.current = Math.abs(r.main);
      } else if (c.type === 'led') {
        const { maxCurrent } = LED_COLORS[c.color] || LED_COLORS.red;
        c.current = Math.max(0, r.main);
        // Perceived brightness is not linear with current
        c.brightness = c.current < 5e-5 ? 0 : Math.min(1, Math.sqrt(c.current / 0.02));
        if (c.current > maxCurrent) {
          logs.push({
            level: 'warn',
            text: `⚠️ ${c.name} está com ${(c.current * 1000).toFixed(0)} mA (máximo: ${maxCurrent * 1000} mA). Use um resistor maior.`
          });
        } else if (r.drop < -1.5) {
          logs.push({ level: 'warn', text: `🔄 ${c.name} está invertido: o ânodo (+) deve ficar do lado do positivo.` });
        }
      } else if (c.type === 'buzzer') {
        c.current = Math.max(0, r.main);
        c.isActive = r.drop >= BUZZER_MIN_VOLTAGE;
        if (r.drop < -1.5) {
          logs.push({ level: 'warn', text: `🔄 ${c.name} está invertido: troque os pinos (+) e (-).` });
        }
      } else if (c.type === 'transistor_npn') {
        c.current = r.main;
        c.baseCurrent = r.base;
        c.isConducting = r.main > 1e-4;
        if (r.base > NPN_MAX_BASE) {
          logs.push({ level: 'warn', text: `⚠️ ${c.name}: corrente de base excessiva. Coloque um resistor (ex.: 1kΩ) na base.` });
        }
        if (r.main > NPN_MAX_COLLECTOR) {
          logs.push({ level: 'warn', text: `⚠️ ${c.name}: corrente de coletor acima de 600 mA.` });
        }
      }
    }
  }

  /** Mistakes that can be seen without solving the circuit. */
  checkPlacement(components, logs) {
    for (const c of components) {
      const [a, b] = c.type === 'button' ? [c.pins[0], c.pins[2]] : [c.pins[0], c.pins[1]];
      if (c.type !== 'button' && !TWO_LEG_TYPES.includes(c.type)) continue;
      const group = this.groupOf(a);
      if (group && group === this.groupOf(b)) {
        logs.push({
          level: 'warn',
          text: `🔗 ${c.name} está com os terminais na mesma coluna/barramento: os furos já são ligados entre si e ele não tem efeito.`
        });
      }
    }
  }

  checkBurnt(components, logs) {
    for (const c of components) {
      if (c.type === 'led' && c.isBurnt) {
        logs.push({
          level: 'danger',
          text: `💥 ${c.name} QUEIMOU por excesso de corrente. Corrija o circuito e troque o LED no Inspetor.`
        });
      }
    }
  }

  resetComponents(components) {
    for (const c of components) {
      if ('current' in c) c.current = 0;
      if (c.type === 'led') c.brightness = 0;
      if (c.type === 'buzzer') c.isActive = false;
      if (c.type === 'resistor') c.voltageDrop = 0;
      if (c.type === 'transistor_npn') {
        c.baseCurrent = 0;
        c.isConducting = false;
      }
    }
  }

  measureVoltage(pinIdA, pinIdB = null) {
    const vA = this.nodeVoltages.get(pinIdA) || 0;
    const vB = pinIdB ? this.nodeVoltages.get(pinIdB) || 0 : 0; // without a second probe: relative to GND
    return vA - vB;
  }
}
