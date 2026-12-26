/** Properties panel of the selected component. */

import { LED_COLORS, WIRE_COLORS, formatSI, getResistorBands } from '../engine/components.js';

const kOhm = ohms => `${(ohms / 1000).toFixed(2)} kΩ`;
const EMPTY = 'Selecione um componente para ver seus valores, ajustar parâmetros ou interagir.';

const numberField = (id, label, value, min, step) => `
  <div class="prop-group">
    <label class="prop-label" for="${id}">${label}</label>
    <input type="number" class="prop-input" id="${id}" value="${value}" min="${min}" step="${step}">
  </div>`;

const selectField = (id, label, options, current) => `
  <div class="prop-group">
    <label class="prop-label" for="${id}">${label}</label>
    <select class="prop-input" id="${id}">
      ${options.map(([value, name]) => `<option value="${value}" ${value === current ? 'selected' : ''}>${name}</option>`).join('')}
    </select>
  </div>`;

const sliderField = (id, label, reading, value) => `
  <div class="prop-group">
    <label class="prop-label" for="${id}">${label} (<span data-reading="${reading}"></span>):</label>
    <div class="slider-group">
      <input type="range" class="slider" id="${id}" min="0" max="1" step="0.01" value="${value}">
    </div>
  </div>`;

const readings = (...rows) => `
  <div class="prop-readings">${rows.map(([name, key, suffix = '']) => `${name}: <b data-reading="${key}"></b>${suffix}`).join('<br>')}</div>`;

const replaceButton = '<button class="btn btn-primary btn-block" id="btnReplacePart" hidden>🔧 Trocar peça queimada</button>';

export class Inspector {
  /**
   * @param {object} handlers
   * @param {(comp) => void} handlers.onEdit    a parameter that identifies the circuit changed
   * @param {() => void} handlers.onAdjust      something was operated (slider, switch, replacement)
   * @param {(pinId) => string} handlers.describePin
   */
  constructor(handlers) {
    this.handlers = handlers;
    this.comp = null;
    this.title = document.getElementById('selectedCompTitle');
    this.badge = document.getElementById('selectedCompBadge');
    this.details = document.getElementById('selectedCompDetails');
  }

  /** Rebuilds the panel. Use refresh() for new values, to keep focus and slider drags. */
  show(comp) {
    this.comp = comp;
    if (!comp) {
      this.title.textContent = 'Nenhum Selecionado';
      this.badge.textContent = 'Clique no circuito';
      this.details.textContent = EMPTY;
      return;
    }
    this.badge.textContent = comp.label ?? '';
    this.details.innerHTML = `${this.fields(comp)}
      <div class="prop-pins">
        <span class="prop-label">Conexões:</span>
        <div>${comp.pins.map(p => `${p.name}: <b>${this.handlers.describePin(p.pinId)}</b>`).join('<br>')}</div>
      </div>`;
    this.bind(comp);
    this.refresh();
  }

  fields(comp) {
    switch (comp.type) {
      case 'resistor':
        return `${numberField('propResistorVal', 'Resistência (Ω):', comp.resistance, 1, 10)}
          <div class="prop-group">
            <span class="prop-label">Código de Cores (4 faixas):</span>
            <div class="resistor-band-preview" id="resistorBands"></div>
          </div>
          ${readings(['Tensão', 'u'], ['Corrente', 'i'], ['Potência', 'p'])}`;
      case 'battery':
        return `${numberField('propVoltage', 'Tensão (V):', comp.voltage, 0.1, 0.5)}
          <button class="btn btn-primary btn-block" id="btnTogglePart"></button>
          ${readings(['Corrente fornecida', 'i'], ['Potência', 'p'])}`;
      case 'lamp':
        return `${numberField('propLampV', 'Tensão nominal (V):', comp.ratedVoltage, 0.5, 0.5)}
          ${numberField('propLampP', 'Potência nominal (W):', comp.ratedPower, 0.1, 0.1)}
          ${readings(['Estado', 'state'], ['Resistência', 'r'], ['Tensão', 'u'], ['Corrente', 'i'], ['Potência', 'p'])}
          ${replaceButton}`;
      case 'led':
        return `${selectField('propLedColor', 'Cor do LED:', Object.entries(LED_COLORS).map(([k, v]) => [k, v.name]), comp.color)}
          ${readings(['Estado', 'state'], ['Corrente', 'i', ' (Máx: 30 mA)'])}
          ${replaceButton}`;
      case 'potentiometer':
        return `${sliderField('propPotRatio', 'Giro', 'ratio', comp.ratio)}
          ${numberField('propPotTotal', 'Resistência total (Ω):', comp.totalResistance, 10, 100)}
          ${readings(['Terminal 1 ao cursor', 'r1'], ['Cursor ao terminal 2', 'r2'])}`;
      case 'ldr':
        return `${sliderField('propLdrLight', 'Luz Ambiente', 'light', comp.lightLevel)}
          ${readings(['Resistência Atual', 'r'], ['Corrente', 'i'])}`;
      case 'button':
      case 'switch':
        return `<button class="btn btn-primary btn-block" id="btnTogglePart"></button>
          ${comp.momentary ? '<div class="prop-readings">Só conduz enquanto você o mantém pressionado no desenho. Aqui você pode travá-lo.</div>' : ''}`;
      case 'buzzer':
        return readings(['Estado', 'state'], ['Corrente', 'i']);
      case 'transistor_npn':
        return readings(['Estado', 'state'], ['Corrente de coletor', 'i'], ['Corrente de base', 'ib']);
      case 'ammeter':
        return `${readings(['Leitura', 'value'])}<div class="prop-readings">Ligue em <b>série</b>: a corrente precisa passar por ele.</div>`;
      case 'voltmeter':
        return `${readings(['Leitura', 'value'])}<div class="prop-readings">Ligue em <b>paralelo</b> com a peça que quer medir.</div>`;
      case 'wire':
        return `${this.handlers.showsWireColor() ? selectField('propWireColor', 'Cor:', WIRE_COLORS.map(w => [w.hex, w.name]), comp.color) : ''}
          ${readings(['Corrente', 'i'])}`;
      default:
        return '';
    }
  }

  readingsOf(comp) {
    const i = formatSI(comp.current ?? 0, 'A');
    switch (comp.type) {
      case 'resistor':
        return { u: formatSI(comp.voltageDrop, 'V'), i, p: formatSI(comp.power, 'W') };
      case 'battery':
        return { i, p: formatSI(comp.current * comp.voltage, 'W') };
      case 'lamp':
        return {
          state: comp.isBurnt ? '💥 QUEIMADA' : comp.brightness > 0 ? '💡 Acesa' : '⚪ Apagada',
          r: formatSI(comp.resistance, 'Ω'),
          u: formatSI(comp.voltageDrop, 'V'),
          i,
          p: formatSI(comp.power, 'W')
        };
      case 'led':
        return { state: comp.isBurnt ? '💥 QUEIMADO' : comp.brightness > 0 ? '💡 Aceso' : '⚪ Apagado', i };
      case 'potentiometer':
        return {
          ratio: `${Math.round(comp.ratio * 100)}%`,
          r1: kOhm(comp.getEffectiveResistance1()),
          r2: kOhm(comp.getEffectiveResistance2())
        };
      case 'ldr':
        return { light: `${Math.round(comp.lightLevel * 100)}%`, r: formatSI(comp.getResistance(), 'Ω'), i };
      case 'buzzer':
        return { state: comp.isActive ? '🔔 Tocando' : '🔕 Silencioso', i };
      case 'transistor_npn':
        return { state: comp.isConducting ? '✅ Conduzindo' : '⛔ Cortado', i, ib: formatSI(comp.baseCurrent, 'A') };
      case 'ammeter':
      case 'voltmeter':
        return { value: formatSI(comp.reading, comp.unit) };
      case 'wire':
        return { i };
      default:
        return {};
    }
  }

  /** Updates only the numbers and button labels, keeping inputs intact. */
  refresh() {
    const { comp, details } = this;
    if (!comp) return;
    this.title.textContent = comp.name;
    for (const [name, value] of Object.entries(this.readingsOf(comp))) {
      const el = details.querySelector(`[data-reading="${name}"]`);
      if (el) el.textContent = value;
    }
    const replace = details.querySelector('#btnReplacePart');
    if (replace) replace.hidden = !comp.isBurnt;

    const toggle = details.querySelector('#btnTogglePart');
    if (toggle) {
      toggle.textContent = comp.type === 'battery' ? (comp.isOn ? '🔌 Desligar' : '⚡ Ligar')
        : comp.momentary ? (comp.isPressed ? '🔓 Soltar Botão' : '🔒 Travar Pressionado')
        : (comp.isPressed ? '🔓 Abrir chave' : '🔒 Fechar chave');
    }
    const bands = details.querySelector('#resistorBands');
    if (bands) {
      bands.innerHTML = getResistorBands(comp.resistance)
        .map(b => `<div class="color-band" style="background-color: ${b.color};" title="${b.name}"></div>`).join('');
    }
  }

  bind(comp) {
    const on = (id, event, fn) => this.details.querySelector(id)?.addEventListener(event, fn);
    // Numbers apply on 'change', not 'input': typing 4700 would go through 4Ω and burn things
    const number = (id, min, read, write) => on(id, 'change', (e) => {
      const value = parseFloat(e.target.value);
      if (value >= min) write(value);
      e.target.value = read();
      this.handlers.onEdit();
    });
    number('#propResistorVal', 1, () => comp.resistance, v => comp.setResistance(v));
    number('#propVoltage', 0.1, () => comp.voltage, v => comp.setVoltage(v));
    number('#propLampV', 0.5, () => comp.ratedVoltage, (v) => { comp.ratedVoltage = v; });
    number('#propLampP', 0.1, () => comp.ratedPower, (v) => { comp.ratedPower = v; });
    number('#propPotTotal', 10, () => comp.totalResistance, v => comp.setTotalResistance(v));

    on('#propLedColor', 'change', (e) => { comp.setColor(e.target.value); this.handlers.onEdit(); });
    on('#propWireColor', 'change', (e) => { comp.color = e.target.value; this.handlers.onEdit(); });
    on('#propPotRatio', 'input', (e) => { comp.setRatio(parseFloat(e.target.value)); this.handlers.onAdjust(); });
    on('#propLdrLight', 'input', (e) => { comp.setLightLevel(parseFloat(e.target.value)); this.handlers.onAdjust(); });
    on('#btnReplacePart', 'click', () => { comp.isBurnt = false; this.handlers.onAdjust(); });
    on('#btnTogglePart', 'click', () => {
      if (comp.type === 'battery') comp.isOn = !comp.isOn;
      else comp.toggle();
      this.handlers.onAdjust();
    });
  }
}
