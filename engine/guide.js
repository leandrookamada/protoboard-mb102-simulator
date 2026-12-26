/**
 * Physical assembly guide, generated from the components actually on the board,
 * so the instructions always match the circuit being simulated.
 */

import { WIRE_COLORS, LED_COLORS, getResistorBands, formatResistance, formatSI } from './components.js';

/** Which side the flat face of a PN2222A points to, given its hole positions. */
function flatSide(board, comp) {
  const c = board.getPin(comp.pins[0].pinId);
  const e = board.getPin(comp.pins[2].pinId);
  if (c.y !== e.y) return null;
  return c.x < e.x ? 'A' : 'J';
}

function describeStep(board, comp) {
  const [p0, p1, p2] = comp.pins.map(p => `<b>${board.describePin(p.pinId)}</b>`);

  switch (comp.type) {
    case 'wire': {
      const color = WIRE_COLORS.find(w => w.hex === comp.color).name.replace(/ \(.*/, '').toLowerCase();
      return `Ligue um jumper ${color} entre ${p0} e ${p1}.`;
    }
    case 'resistor': {
      const bands = getResistorBands(comp.resistance).map(b => b.name.toLowerCase()).join(', ');
      return `Encaixe o resistor de ${formatResistance(comp.resistance)} (faixas: ${bands}) entre ${p0} e ${p1}. Não tem polaridade.`;
    }
    case 'led':
      return `Encaixe o LED ${LED_COLORS[comp.color].name.toLowerCase()}: perna longa (ânodo, +) em ${p0} e perna curta (cátodo, −) em ${p1}.`;
    case 'button': {
      const holes = comp.pins.map(p => `<b>${board.describePin(p.pinId)}</b>`).join(', ');
      return `Encaixe o push-button atravessando o canal central, com as pernas em ${holes}.`;
    }
    case 'potentiometer':
      return `Encaixe o potenciômetro de ${formatResistance(comp.totalResistance)} com os terminais em ${p0}, ${p1} (cursor) e ${p2}.`;
    case 'ldr':
      return `Encaixe o sensor LDR entre ${p0} e ${p1}. Não tem polaridade.`;
    case 'buzzer':
      return `Encaixe o buzzer com o pino (+) em ${p0} e o pino (−) em ${p1}.`;
    case 'transistor_npn': {
      const side = flatSide(board, comp);
      return `Encaixe o transistor NPN: coletor em ${p0}, base em ${p1} e emissor em ${p2}.`
        + (side ? ` No PN2222A, a face plana fica virada para a linha ${side}.` : '')
        + ' A pinagem muda entre modelos e fabricantes: confira no datasheet do seu.';
    }
    default:
      return null;
  }
}

/** @returns {string[]} steps as HTML (built only from internal data) */
export function buildAssemblySteps(board, components, tip = null) {
  const steps = components.map(c => describeStep(board, c)).filter(Boolean);
  if (steps.length === 0) return [];

  const supply = components.find(c => c.type === 'power_module');
  if (supply) {
    const volts = supply.voltageTop.toFixed(1).replace('.', ',');
    steps.push(
      `Com a fonte <b>desligada</b>, encaixe o módulo MB-102 na ponta esquerda, nos barramentos (+) e (−), com os jumpers de seleção em <b>${volts} V</b>.`,
      'Confira todas as ligações e só então ligue a chave do módulo.'
    );
  }
  if (tip) steps.push(tip);
  return steps;
}

/** Steps to join real parts by their legs, without breadboard. */
export function buildBenchSteps(surface, components, tip = null) {
  const parts = components.filter(c => c.type !== 'wire');
  if (parts.length === 0) return [];

  const joints = new Map(); // point -> legs meeting there
  let wireCount = 0;
  for (const c of components) {
    const name = c.type === 'wire' ? `fio ${++wireCount}` : c.displayName;
    for (const p of c.pins) {
      if (!joints.has(p.pinId)) joints.set(p.pinId, []);
      const leg = p.name.replace(/ \(.*/, '').toLowerCase();
      joints.get(p.pinId).push({ comp: c, text: `<b>${name}</b> (${leg})` });
    }
  }

  const list = parts.map(c => c.displayName).join(', ');
  const steps = [`Separe as peças: ${list}${wireCount ? ` e ${wireCount} fio(s)` : ''}.`];
  // Batteries last, so that nothing is powered while the rest is being joined
  const connected = [...joints.values()].filter(legs => legs.length > 1);
  const hasBattery = legs => legs.some(l => l.comp.type === 'battery');
  for (const legs of [...connected.filter(l => !hasBattery(l)), ...connected.filter(hasBattery)]) {
    steps.push(`Junte ${legs.map(l => l.text).join(' com ')}.`);
  }
  const loose = [...joints.values()].filter(legs => legs.length === 1 && legs[0].comp.type !== 'button');
  if (loose.length) steps.push(`Ainda soltos: ${loose.map(l => l[0].text).join(', ')}.`);
  if (tip) steps.push(tip);
  return steps;
}

/** Voltage, current and power of each part, as in a school exercise. */
export function buildCalculations(components) {
  const rows = [];
  for (const c of components) {
    if (c.type === 'battery') {
      rows.push({ label: c.label, value: `${formatSI(c.voltage, 'V')}`, u: c.isOn ? c.voltage : 0, i: c.current });
    } else if (c.type === 'resistor' || c.type === 'lamp') {
      rows.push({ label: c.label, value: formatResistance(c.resistance), u: c.voltageDrop, i: c.current });
    }
  }
  const table = rows.map(({ label, value, u, i }) => ({
    label, value, u: formatSI(u, 'V'), i: formatSI(i, 'A'), p: formatSI(u * i, 'W')
  }));

  const batteries = components.filter(c => c.type === 'battery' && c.isOn);
  const [source] = batteries;
  const equivalent = batteries.length === 1 && source.current > 1e-6
    ? `R<sub>eq</sub> = U ÷ I = ${formatSI(source.voltage, 'V')} ÷ ${formatSI(source.current, 'A')} = <b>${formatSI(source.voltage / source.current, 'Ω')}</b>`
    : null;
  return { table, equivalent };
}
