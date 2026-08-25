/**
 * Circuit Simulation Engine for MB-102 Breadboard
 * Performs DC electrical network analysis, node voltage calculation, 
 * component state updates, short-circuit detection, and overload protection.
 */

import { LED_COLORS } from './components.js';

export class CircuitSimulator {
  constructor(breadboard, audioEngine) {
    this.breadboard = breadboard;
    this.audioEngine = audioEngine;
    
    this.isSimulating = true;
    this.isShortCircuit = false;
    this.totalCurrent = 0; // in mA
    this.totalPower = 0; // in mW
    this.nodeVoltages = new Map(); // pinId -> voltage (V)
    this.analysisLogs = [];
  }

  step(components) {
    this.analysisLogs = [];
    this.isShortCircuit = false;
    this.totalCurrent = 0;
    this.totalPower = 0;
    this.nodeVoltages.clear();

    // 1. Find Power Module(s)
    const powerModules = components.filter(c => c.type === 'power_module');
    const hasActivePower = powerModules.some(p => p.isOn);

    if (!hasActivePower) {
      // All zero
      this.resetComponents(components);
      if (this.audioEngine) this.audioEngine.stopBuzzer();
      return {
        isShortCircuit: false,
        totalCurrent: 0,
        totalPower: 0,
        nodeVoltages: this.nodeVoltages,
        logs: ['Alimentação desligada.']
      };
    }

    // 2. Build Union-Find / Net Graph of perfectly connected points (wires, closed buttons, breadboard rails/strips)
    const pinToNet = new Map();
    const netMembers = new Map(); // netId -> Set of pinIds
    let nextNetId = 1;

    const getPinGroup = (pinId) => {
      const pin = this.breadboard.getPin(pinId);
      return pin ? pin.group : pinId;
    };

    const joinPins = (pinA, pinB) => {
      if (!pinA || !pinB) return;
      const groupA = getPinGroup(pinA);
      const groupB = getPinGroup(pinB);

      let netA = pinToNet.get(groupA);
      let netB = pinToNet.get(groupB);

      if (!netA && !netB) {
        const id = nextNetId++;
        pinToNet.set(groupA, id);
        pinToNet.set(groupB, id);
        netMembers.set(id, new Set([groupA, groupB]));
      } else if (netA && !netB) {
        pinToNet.set(groupB, netA);
        netMembers.get(netA).add(groupB);
      } else if (!netA && netB) {
        pinToNet.set(groupA, netB);
        netMembers.get(netB).add(groupA);
      } else if (netA !== netB) {
        // Merge netB into netA
        const membersB = netMembers.get(netB);
        for (const item of membersB) {
          pinToNet.set(item, netA);
          netMembers.get(netA).add(item);
        }
        netMembers.delete(netB);
      }
    };

    // Connect jumper wires (0 ohm link)
    components.filter(c => c.type === 'wire').forEach(wire => {
      const p1 = wire.pins[0].pinId;
      const p2 = wire.pins[1].pinId;
      if (p1 && p2) {
        joinPins(p1, p2);
      }
    });

    // Connect closed pushbuttons (0 ohm link between 1A/1B and 2A/2B when pressed)
    components.filter(c => c.type === 'button').forEach(btn => {
      const p1 = btn.pins[0].pinId; // 1A
      const p2 = btn.pins[1].pinId; // 1B
      const p3 = btn.pins[2].pinId; // 2A
      const p4 = btn.pins[3].pinId; // 2B
      
      // 1A always connected to 1B
      if (p1 && p2) joinPins(p1, p2);
      // 2A always connected to 2B
      if (p3 && p4) joinPins(p3, p4);

      if (btn.isPressed) {
        if (p1 && p3) joinPins(p1, p3);
        if (p1 && p4) joinPins(p1, p4);
        if (p2 && p3) joinPins(p2, p3);
        if (p2 && p4) joinPins(p2, p4);
      }
    });

    // 3. Assign Fixed Voltage Sources (VCC & GND nets)
    const fixedVoltages = new Map(); // netId -> voltage

    powerModules.forEach(pm => {
      if (!pm.isOn) return;
      
      // Top rails
      const topPlusNet = pinToNet.get('TOP_PLUS') || (nextNetId++, pinToNet.set('TOP_PLUS', nextNetId - 1), nextNetId - 1);
      const topMinusNet = pinToNet.get('TOP_MINUS') || (nextNetId++, pinToNet.set('TOP_MINUS', nextNetId - 1), nextNetId - 1);
      
      // Bottom rails
      const botPlusNet = pinToNet.get('BOTTOM_PLUS') || (nextNetId++, pinToNet.set('BOTTOM_PLUS', nextNetId - 1), nextNetId - 1);
      const botMinusNet = pinToNet.get('BOTTOM_MINUS') || (nextNetId++, pinToNet.set('BOTTOM_MINUS', nextNetId - 1), nextNetId - 1);

      fixedVoltages.set(topPlusNet, pm.voltageTop);
      fixedVoltages.set(topMinusNet, 0.0);
      fixedVoltages.set(botPlusNet, pm.voltageBottom);
      fixedVoltages.set(botMinusNet, 0.0);
    });

    // Check direct Short Circuit (e.g. Top Plus merged with Top Minus)
    for (const [netId, v] of fixedVoltages.entries()) {
      for (const [otherNetId, otherV] of fixedVoltages.entries()) {
        if (netId === otherNetId && Math.abs(v - otherV) > 1.0) {
          this.isShortCircuit = true;
          this.analysisLogs.push('⚠️ CURTO-CIRCUITO DETECTADO! VCC conectado diretamente ao GND!');
          this.resetComponents(components);
          if (this.audioEngine) this.audioEngine.stopBuzzer();
          return {
            isShortCircuit: true,
            totalCurrent: 9999,
            totalPower: 9999,
            nodeVoltages: this.nodeVoltages,
            logs: this.analysisLogs
          };
        }
      }
    }

    // 4. Electrical Solver for DC Currents and Component States
    // Build network of two-terminal / three-terminal components
    const netVoltageEstimates = new Map();
    for (const [netId, v] of fixedVoltages.entries()) {
      netVoltageEstimates.set(netId, v);
    }

    const getNetVoltage = (pinId) => {
      if (!pinId) return 0;
      const group = getPinGroup(pinId);
      const netId = pinToNet.get(group);
      if (netId !== undefined && netVoltageEstimates.has(netId)) {
        return netVoltageEstimates.get(netId);
      }
      return 0;
    };

    // Calculate currents across active paths
    let buzzerSounding = false;

    // Evaluate Transistors first to see if they conduct
    components.filter(c => c.type === 'transistor_npn').forEach(t => {
      const pC = t.pins[0].pinId;
      const pB = t.pins[1].pinId;
      const pE = t.pins[2].pinId;
      const vB = getNetVoltage(pB);
      const vE = getNetVoltage(pE);

      if (vB - vE > t.vbe) {
        t.isConducting = true;
        // Transistor connects C to E when saturated
        if (pC && pE) {
          joinPins(pC, pE);
        }
      } else {
        t.isConducting = false;
      }
    });

    // Calculate loads (LEDs, Resistors, Buzzers, LDRs, Potentiometers)
    // Find branches from VCC net to GND net
    components.forEach(comp => {
      if (comp.type === 'resistor') {
        const v1 = getNetVoltage(comp.pins[0].pinId);
        const v2 = getNetVoltage(comp.pins[1].pinId);
        comp.voltageDrop = Math.abs(v1 - v2);
        comp.current = comp.voltageDrop / comp.resistance;
        this.totalCurrent += comp.current * 1000;
        this.totalPower += (comp.voltageDrop * comp.current) * 1000;
      }
      else if (comp.type === 'potentiometer') {
        const v1 = getNetVoltage(comp.pins[0].pinId);
        const vW = getNetVoltage(comp.pins[1].pinId);
        const v2 = getNetVoltage(comp.pins[2].pinId);
        const r1 = comp.getEffectiveResistance1();
        const r2 = comp.getEffectiveResistance2();
        
        // Wiper voltage divider if connected
        if (v1 !== 0 || v2 !== 0) {
          const potCurrent = Math.abs(v1 - v2) / (r1 + r2);
          this.totalCurrent += potCurrent * 1000;
        }
      }
      else if (comp.type === 'ldr') {
        const v1 = getNetVoltage(comp.pins[0].pinId);
        const v2 = getNetVoltage(comp.pins[1].pinId);
        const r = comp.getResistance();
        const vDrop = Math.abs(v1 - v2);
        const cur = vDrop / r;
        this.totalCurrent += cur * 1000;
      }
      else if (comp.type === 'led') {
        const vAnode = getNetVoltage(comp.pins[0].pinId);
        const vCathode = getNetVoltage(comp.pins[1].pinId);
        const conf = LED_COLORS[comp.color] || LED_COLORS.red;

        // Check if there is an in-series resistor or if it's connected straight to supply
        const deltaV = vAnode - vCathode;
        
        if (deltaV > conf.vf) {
          // Check if connected directly across rails without resistor
          const groupAnode = getPinGroup(comp.pins[0].pinId);
          const groupCathode = getPinGroup(comp.pins[1].pinId);
          const netAnode = pinToNet.get(groupAnode);
          const netCathode = pinToNet.get(groupCathode);

          const isDirectToVcc = fixedVoltages.has(netAnode) && fixedVoltages.get(netAnode) >= 3.0;
          const isDirectToGnd = fixedVoltages.has(netCathode) && fixedVoltages.get(netCathode) === 0;

          // Estimate current: check if other resistors exist in the connected path
          const connectedResistors = components.filter(c => 
            c.type === 'resistor' && 
            (pinToNet.get(getPinGroup(c.pins[0].pinId)) === netAnode ||
             pinToNet.get(getPinGroup(c.pins[1].pinId)) === netAnode ||
             pinToNet.get(getPinGroup(c.pins[0].pinId)) === netCathode ||
             pinToNet.get(getPinGroup(c.pins[1].pinId)) === netCathode)
          );

          let seriesR = connectedResistors.reduce((acc, r) => acc + r.resistance, 0);

          // Check if potentiometer is in path
          components.filter(c => c.type === 'potentiometer').forEach(pot => {
            const potNetW = pinToNet.get(getPinGroup(pot.pins[1].pinId));
            if (potNetW === netAnode || potNetW === netCathode) {
              seriesR += pot.getEffectiveResistance1();
            }
          });

          if (seriesR < 15 && isDirectToVcc && isDirectToGnd) {
            // Direct 5V / 3.3V without resistor => BURNS OUT!
            comp.isBurnt = true;
            comp.brightness = 0;
            comp.current = 0;
            this.analysisLogs.push(`💥 O ${comp.name} QUEIMOU! Conectado diretamente sem resistor limitador de corrente.`);
          } else {
            const rEffective = Math.max(seriesR, 10);
            const current = (deltaV - conf.vf) / rEffective;
            comp.current = current;
            comp.brightness = Math.min(1.0, Math.max(0.1, current / 0.015));
            this.totalCurrent += current * 1000;
          }
        } else {
          comp.current = 0;
          comp.brightness = 0;
        }
      }
      else if (comp.type === 'buzzer') {
        const vPos = getNetVoltage(comp.pins[0].pinId);
        const vNeg = getNetVoltage(comp.pins[1].pinId);
        const deltaV = vPos - vNeg;

        if (deltaV >= 2.5) {
          comp.isActive = true;
          comp.current = deltaV / 120; // ~40mA
          buzzerSounding = true;
          this.totalCurrent += comp.current * 1000;
        } else {
          comp.isActive = false;
          comp.current = 0;
        }
      }
    });

    // Handle Audio output for Buzzer
    if (this.audioEngine) {
      if (buzzerSounding) {
        this.audioEngine.startBuzzer(2300, 0.15);
      } else {
        this.audioEngine.stopBuzzer();
      }
    }

    // Populate pin voltages for inspection tool / multimeter
    for (const [pinId, pin] of this.breadboard.pins.entries()) {
      const v = getNetVoltage(pinId);
      this.nodeVoltages.set(pinId, v);
    }

    return {
      isShortCircuit: false,
      totalCurrent: Math.round(this.totalCurrent),
      totalPower: Math.round(this.totalPower),
      nodeVoltages: this.nodeVoltages,
      logs: this.analysisLogs
    };
  }

  resetComponents(components) {
    components.forEach(c => {
      if (c.type === 'led') {
        c.brightness = 0;
        c.current = 0;
      } else if (c.type === 'buzzer') {
        c.isActive = false;
        c.current = 0;
      } else if (c.type === 'resistor') {
        c.current = 0;
        c.voltageDrop = 0;
      }
    });
  }

  measureVoltage(pinIdA, pinIdB = null) {
    const vA = this.nodeVoltages.get(pinIdA) || 0;
    if (!pinIdB) return vA; // Voltage relative to GND
    const vB = this.nodeVoltages.get(pinIdB) || 0;
    return vA - vB;
  }
}
