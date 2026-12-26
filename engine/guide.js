/**
 * Physical assembly guide, generated from the components actually on the board,
 * so the instructions always match the circuit being simulated.
 */

import { WIRE_COLORS, LED_COLORS, getResistorBands, formatResistance } from './components.js';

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
