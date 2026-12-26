/**
 * Application Controller for MB-102 Protoboard Simulator
 */

import { BreadboardModel } from './engine/breadboard.js';
import { AudioEngine } from './engine/audio.js';
import { CircuitSimulator } from './engine/simulator.js';
import {
  PowerModuleComponent,
  ResistorComponent,
  LedComponent,
  PushButtonComponent,
  PotentiometerComponent,
  LdrComponent,
  BuzzerComponent,
  TransistorNpnComponent,
  WireComponent,
  LED_COLORS,
  getResistorBands
} from './engine/components.js';
import { SAMPLE_CIRCUITS } from './engine/circuits.js';
import { buildAssemblySteps } from './engine/guide.js';
import {
  FLEXIBLE_TYPES,
  findOccupant,
  flipComponent,
  moveComponent,
  moveLeg,
  planPlacement
} from './engine/placement.js';

const DRAG_THRESHOLD = 6; // screen pixels before a press becomes a drag
const DEFAULT_GUIDE_TITLE = 'Montagem na Protoboard Real';
const DEFAULT_GUIDE_DESC = 'Passo a passo do circuito que está na tela, nos mesmos furos da sua protoboard física MB-102.';

const mA = amps => `${(amps * 1000).toFixed(1)} mA`;
const kOhm = ohms => `${(ohms / 1000).toFixed(2)} kΩ`;

class App {
  constructor() {
    this.canvas = document.getElementById('circuitCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.container = document.getElementById('canvasContainer');

    this.breadboard = new BreadboardModel();
    this.audioEngine = new AudioEngine();
    this.simulator = new CircuitSimulator(this.breadboard, this.audioEngine);

    this.components = [];
    this.preset = null; // example currently on the board, until the user edits it
    this.selectedComponent = null;
    this.activeTool = null; // 'wire', 'resistor', 'led', etc.
    this.wireColor = '#ef4444';
    this.wireStartPin = null;

    // Multimeter State
    this.multimeterActive = false;
    this.probeRedPin = null;
    this.probeBlackPin = null; // null = GND
    this.activeProbe = 'red';

    // Viewport Transform (Zoom & Pan)
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;

    // Interaction State
    this.hoveredPin = null;
    this.gesture = null; // pointer press in progress: pan, drag or button press

    this.initCanvasSize();
    this.initUI();
    this.initEvents();

    // Load initial default circuit (1. LED com Resistor)
    this.loadPresetCircuit('led_resistor');

    // Start simulation & animation loop
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  initCanvasSize() {
    const rect = this.container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;
    this.ctx.scale(dpr, dpr);

    // Fit the whole board in the available area
    const dim = this.breadboard.getDimensions();
    const margin = 20;
    this.zoom = Math.max(0.4, Math.min(1.5, (rect.width - margin * 2) / dim.width, (rect.height - margin * 2) / dim.height));
    this.panX = Math.max(margin, (rect.width - dim.width * this.zoom) / 2);
    this.panY = Math.max(margin, (rect.height - dim.height * this.zoom) / 2);
  }

  initUI() {
    // Populate Circuit Presets Dropdown
    const select = document.getElementById('selectCircuitPreset');
    SAMPLE_CIRCUITS.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.title} (${c.difficulty})`;
      select.appendChild(opt);
    });

    select.addEventListener('change', (e) => {
      if (e.target.value) {
        this.loadPresetCircuit(e.target.value);
      }
    });

    // Power Switch
    const btnPower = document.getElementById('btnPowerSwitch');
    btnPower.addEventListener('click', () => {
      const pwr = this.components.find(c => c.type === 'power_module');
      if (pwr) {
        pwr.togglePower();
      } else {
        // Add a power module if none exists
        this.components.unshift(this.createPowerModule());
        this.onCircuitEdited();
      }
      this.updatePowerButtonUI();
      this.runSimulation();
    });

    // Voltage select
    const selectVoltage = document.getElementById('selectVoltage');
    selectVoltage.addEventListener('change', (e) => {
      const val = parseFloat(e.target.value);
      this.components.filter(c => c.type === 'power_module').forEach(pm => {
        pm.voltageTop = val;
        pm.voltageBottom = val;
      });
      this.updatePowerButtonUI();
      this.updateGuideUI();
      this.runSimulation();
    });

    // Clear Board
    document.getElementById('btnClearBoard').addEventListener('click', () => {
      if (confirm('Deseja limpar todos os componentes da protoboard?')) {
        this.components = [this.createPowerModule()];
        this.selectedComponent = null;
        this.wireStartPin = null;
        this.onCircuitEdited();
        this.updatePowerButtonUI();
        this.updateInspectorUI();
        this.runSimulation();
      }
    });

    // Wire Color Picker
    const swatches = document.querySelectorAll('.wire-color-swatch');
    swatches.forEach(s => {
      s.addEventListener('click', () => {
        swatches.forEach(sw => sw.classList.remove('active'));
        s.classList.add('active');
        this.wireColor = s.getAttribute('data-color');
        this.setTool('wire');
      });
    });

    document.getElementById('btnToolWire').addEventListener('click', () => {
      this.setTool(this.activeTool === 'wire' ? null : 'wire');
    });

    // Component Toolbox Items
    document.querySelectorAll('.tool-item').forEach(item => {
      item.addEventListener('click', () => {
        const tool = item.getAttribute('data-tool');
        const val = item.getAttribute('data-val');
        const color = item.getAttribute('data-color');

        this.setTool(tool, { val, color });
      });
    });

    // Zoom and Canvas Buttons
    document.getElementById('btnZoomIn').addEventListener('click', () => this.adjustZoom(0.15));
    document.getElementById('btnZoomOut').addEventListener('click', () => this.adjustZoom(-0.15));
    document.getElementById('btnResetZoom').addEventListener('click', () => this.initCanvasSize());

    document.getElementById('btnRotateSelected').addEventListener('click', () => this.rotateSelected());
    document.getElementById('btnDeleteSelected').addEventListener('click', () => this.deleteSelected());

    // Multimeter button
    document.getElementById('btnMultimeterMode').addEventListener('click', () => {
      this.setMultimeter(!this.multimeterActive);
      this.switchTab('tabMultimeter');
    });
    document.getElementById('probeRedStatus').addEventListener('click', () => this.selectProbe('red'));
    document.getElementById('probeBlackStatus').addEventListener('click', () => this.selectProbe('black'));

    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tabId = btn.getAttribute('data-tab');
        this.switchTab(tabId);
      });
    });
  }

  createPowerModule() {
    const pwr = new PowerModuleComponent();
    const volts = parseFloat(document.getElementById('selectVoltage').value);
    pwr.voltageTop = volts;
    pwr.voltageBottom = volts;
    return pwr;
  }

  setMultimeter(active) {
    if (active) this.setTool(null);
    this.multimeterActive = active;
    document.getElementById('btnMultimeterMode').classList.toggle('btn-primary', active);
    this.setHint(active ? '📟 Clique em um furo para a ponta vermelha. Botão direito (ou a ponta preta no painel) posiciona o COM.' : '');
  }

  selectProbe(probe) {
    this.activeProbe = probe;
    if (!this.multimeterActive) this.setMultimeter(true);
    this.updateMultimeterUI();
  }

  placeProbe(probe, pin) {
    if (probe === 'red') this.probeRedPin = pin.id;
    else this.probeBlackPin = pin.id;
    this.updateMultimeterUI();
  }

  switchTab(tabId) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === tabId));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.toggle('active', c.id === tabId));
  }

  setHint(text) {
    const hint = document.getElementById('floatingHint');
    if (text) {
      hint.style.display = 'flex';
      hint.querySelector('span').textContent = text;
    } else {
      hint.style.display = 'none';
    }
  }

  setTool(tool, extraProps = {}) {
    if (tool && this.multimeterActive) this.setMultimeter(false);
    this.activeTool = tool;
    this.activeToolProps = extraProps;
    this.wireStartPin = null;

    document.querySelectorAll('.tool-item').forEach(i => i.classList.remove('active'));
    document.getElementById('btnToolWire').classList.toggle('active', tool === 'wire');

    if (tool) {
      this.setHint(`🔧 Modo Inserir: Clique no furo da protoboard onde deseja conectar o componente.`);
    } else {
      this.setHint('');
    }
  }

  loadPresetCircuit(presetId) {
    const preset = SAMPLE_CIRCUITS.find(c => c.id === presetId);
    if (!preset) return;

    this.components = preset.load();
    this.selectedComponent = null;
    this.wireStartPin = null;

    // Keep the voltage the user chose
    const pwr = this.components.find(c => c.type === 'power_module');
    const volts = parseFloat(document.getElementById('selectVoltage').value);
    pwr.voltageTop = volts;
    pwr.voltageBottom = volts;

    this.preset = preset;
    this.updateGuideUI();
    document.getElementById('selectCircuitPreset').value = presetId;
    this.updatePowerButtonUI();
    this.runSimulation();
    this.updateInspectorUI();
  }

  /** Call after any change to which components are on the board or where. */
  onCircuitEdited() {
    this.preset = null;
    document.getElementById('selectCircuitPreset').value = '';
    this.updateGuideUI();
  }

  updateGuideUI() {
    document.getElementById('guideCircuitTitle').textContent = this.preset?.title ?? DEFAULT_GUIDE_TITLE;
    document.getElementById('guideCircuitDesc').textContent = this.preset?.description ?? DEFAULT_GUIDE_DESC;

    const steps = buildAssemblySteps(this.breadboard, this.components, this.preset?.tip);
    if (steps.length === 0) steps.push('Coloque componentes na protoboard ou escolha um exemplo no topo para gerar o passo a passo.');

    const stepList = document.getElementById('guideStepList');
    stepList.innerHTML = '';
    steps.forEach((step, i) => {
      const div = document.createElement('div');
      div.className = 'step-item';
      div.innerHTML = `${i + 1}. ${step}`;
      stepList.appendChild(div);
    });
  }

  updatePowerButtonUI() {
    const pwr = this.components.find(c => c.type === 'power_module');
    const btn = document.getElementById('btnPowerSwitch');
    const icon = document.getElementById('powerIcon');
    const text = document.getElementById('powerText');

    if (pwr && pwr.isOn) {
      btn.className = 'btn power-switch-btn';
      icon.textContent = '⚡';
      text.textContent = `${pwr.voltageTop}V ATIVO`;
    } else {
      btn.className = 'btn power-switch-btn off';
      icon.textContent = '🔌';
      text.textContent = 'DESLIGADO';
    }
  }

  initEvents() {
    window.addEventListener('resize', () => this.initCanvasSize());

    // Canvas pointer events (mouse, pen and touch)
    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.canvas.addEventListener('pointermove', (e) => this.onPointerMove(e));
    this.canvas.addEventListener('pointerup', () => this.onPointerUp());
    this.canvas.addEventListener('pointercancel', () => this.onPointerUp());
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.selectedComponent && !this.isEditingInput(e)) {
          this.deleteSelected();
        }
      } else if (e.key === 'r' || e.key === 'R') {
        if (this.selectedComponent && !this.isEditingInput(e)) {
          this.rotateSelected();
        }
      } else if (e.key === 'Escape') {
        this.setTool(null);
        this.setMultimeter(false);
      }
    });
  }

  isEditingInput(e) {
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left - this.panX) / this.zoom;
    const y = (clientY - rect.top - this.panY) / this.zoom;
    return { x, y };
  }

  onPointerDown(e) {
    if (this.gesture) return; // ignore extra fingers/buttons
    const { x, y } = this.screenToWorld(e.clientX, e.clientY);
    const pin = this.breadboard.findNearestPin(x, y, 16);
    this.canvas.setPointerCapture(e.pointerId);
    this.hoveredPin = pin;

    // Audio Click FX
    this.audioEngine.playClick();

    // 1. Multimeter Probe Placement (left = selected probe, right = black)
    if (this.multimeterActive && pin && e.button !== 1) {
      this.placeProbe(e.button === 2 ? 'black' : this.activeProbe, pin);
      return;
    }

    // 2. Active Tool Insertion (Component or Wire)
    if (this.activeTool && pin && e.button === 0) {
      this.handleToolPlacement(pin);
      return;
    }

    const comp = e.button === 0 && !this.activeTool && !this.multimeterActive ? this.findComponentAt(x, y) : null;

    // 3. Empty area, or middle/right button: pan
    if (!comp) {
      this.gesture = { type: 'pan', lastX: e.clientX, lastY: e.clientY };
      if (e.button === 0 && !this.activeTool && !this.multimeterActive) {
        this.selectedComponent = null;
        this.updateInspectorUI();
      }
      return;
    }

    // 4. Component: select, and press the button / toggle the supply / start a possible drag
    this.selectedComponent = comp;
    if (comp.type === 'power_module') {
      if (comp.isOnSwitch(this.breadboard, x, y)) {
        comp.togglePower();
        this.updatePowerButtonUI();
        this.runSimulation();
      }
      this.updateInspectorUI();
      return;
    }

    this.gesture = {
      type: 'component',
      comp,
      startX: e.clientX,
      startY: e.clientY,
      startWorld: { x, y },
      originPinIds: comp.pins.map(p => p.pinId),
      legIndex: this.findLegAt(comp, x, y),
      dragging: false,
      wasPressed: comp.isPressed
    };
    if (comp.type === 'button') {
      comp.isPressed = true;
      this.runSimulation();
    }
    this.updateInspectorUI();
  }

  onPointerMove(e) {
    const { x, y } = this.screenToWorld(e.clientX, e.clientY);
    this.hoveredPin = this.breadboard.findNearestPin(x, y, 16);
    const g = this.gesture;

    if (!g) {
      if (!this.activeTool && !this.multimeterActive) {
        this.canvas.style.cursor = this.findComponentAt(x, y) ? 'pointer' : 'grab';
      } else {
        this.canvas.style.cursor = 'crosshair';
      }
      return;
    }

    if (g.type === 'pan') {
      this.panX += e.clientX - g.lastX;
      this.panY += e.clientY - g.lastY;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      return;
    }

    if (!g.dragging) {
      if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < DRAG_THRESHOLD) return;
      g.dragging = true;
      this.canvas.style.cursor = 'grabbing';
      if (g.comp.type === 'button') g.comp.isPressed = g.wasPressed;
    }
    // Only the drawing follows the drag; the circuit is simulated again on release,
    // so passing over other holes can't burn anything
    if (g.legIndex >= 0) {
      if (this.hoveredPin) moveLeg(this.components, g.comp, g.legIndex, this.hoveredPin.id);
    } else {
      moveComponent(this.breadboard, this.components, g.comp, g.originPinIds, x - g.startWorld.x, y - g.startWorld.y);
    }
  }

  onPointerUp() {
    const g = this.gesture;
    this.gesture = null;
    if (g?.type !== 'component') return;

    if (g.comp.type === 'button') g.comp.isPressed = g.wasPressed;
    if (g.comp.pins.some((p, i) => p.pinId !== g.originPinIds[i])) this.onCircuitEdited();
    this.runSimulation();
    this.updateInspectorUI();
  }

  onWheel(e) {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
    this.adjustZoom(zoomFactor - 1, e.clientX, e.clientY);
  }

  adjustZoom(delta, clientX = null, clientY = null) {
    const oldZoom = this.zoom;
    this.zoom = Math.max(0.4, Math.min(2.5, this.zoom + delta));

    if (clientX !== null && clientY !== null) {
      const rect = this.canvas.getBoundingClientRect();
      const mouseX = clientX - rect.left;
      const mouseY = clientY - rect.top;
      this.panX = mouseX - (mouseX - this.panX) * (this.zoom / oldZoom);
      this.panY = mouseY - (mouseY - this.panY) * (this.zoom / oldZoom);
    }
  }

  handleToolPlacement(pin) {
    if (this.activeTool === 'wire') {
      if (findOccupant(this.components, pin.id)) {
        this.setHint(`⚠️ O furo ${this.breadboard.describePin(pin.id)} já está ocupado. Use outro da mesma coluna.`);
      } else if (!this.wireStartPin) {
        this.wireStartPin = pin.id;
        this.setHint(`🧶 Ponta 1 em ${this.breadboard.describePin(pin.id)}. Clique no segundo furo para finalizar.`);
      } else {
        if (this.wireStartPin !== pin.id) {
          const wire = new WireComponent(this.wireColor);
          wire.pins[0].pinId = this.wireStartPin;
          wire.pins[1].pinId = pin.id;
          this.components.push(wire);
          this.selectedComponent = wire;
          this.wireStartPin = null;
          this.onCircuitEdited();
          this.runSimulation();
          this.updateInspectorUI();
          this.setHint(`✅ Fio Jumper conectado com sucesso!`);
        }
      }
      return;
    }

    let comp;
    if (this.activeTool === 'power_module') {
      comp = this.createPowerModule();
      this.components = this.components.filter(c => c.type !== 'power_module');
    } else {
      const plan = planPlacement(this.breadboard, this.components, this.activeTool, pin);
      if (plan.error) {
        this.setHint(`⚠️ ${plan.error}`);
        return;
      }
      comp = this.createComponent(this.activeTool, this.activeToolProps);
      plan.pinIds.forEach((id, i) => comp.setPinConnection(i, id));
    }

    this.components.push(comp);
    this.selectedComponent = comp;
    this.setTool(null);
    this.onCircuitEdited();
    this.updatePowerButtonUI();
    this.runSimulation();
    this.updateInspectorUI();
  }

  createComponent(type, { val, color } = {}) {
    switch (type) {
      case 'resistor': return new ResistorComponent(parseInt(val) || 220);
      case 'led': return new LedComponent(color || 'red');
      case 'button': return new PushButtonComponent();
      case 'potentiometer': return new PotentiometerComponent(10000);
      case 'ldr': return new LdrComponent();
      case 'buzzer': return new BuzzerComponent();
      case 'transistor_npn': return new TransistorNpnComponent();
      default: throw new Error(`Componente desconhecido: ${type}`);
    }
  }

  /** Closest component under the point; the one drawn on top wins ties. */
  findComponentAt(x, y) {
    let best = null;
    let bestDist = 12;
    for (const comp of this.components) {
      const dist = comp.distanceTo(this.breadboard, x, y);
      if (dist <= bestDist) {
        best = comp;
        bestDist = dist;
      }
    }
    return best;
  }

  /** Leg under the point that can be moved by itself, or -1 to move the whole component. */
  findLegAt(comp, x, y) {
    if (!FLEXIBLE_TYPES.has(comp.type)) return -1;
    // On short components the legs overlap the body, so only their outer part counts
    const [a, b] = comp.pins.map(p => this.breadboard.getPin(p.pinId));
    const reach = Math.min(9, Math.hypot(a.x - b.x, a.y - b.y) * 0.3);
    return [a, b].findIndex(p => Math.hypot(p.x - x, p.y - y) <= reach);
  }

  rotateSelected() {
    if (!this.selectedComponent) return;
    flipComponent(this.selectedComponent);
    this.onCircuitEdited();
    this.runSimulation();
    this.updateInspectorUI();
  }

  deleteSelected() {
    if (!this.selectedComponent) return;
    this.components = this.components.filter(c => c !== this.selectedComponent);
    this.selectedComponent = null;
    this.gesture = null;
    this.onCircuitEdited();
    this.updatePowerButtonUI();
    this.runSimulation();
    this.updateInspectorUI();
  }

  runSimulation() {
    const result = this.simulator.step(this.components);

    // Update telemetry
    const pwr = this.components.find(c => c.type === 'power_module' && c.isOn);
    const digits = result.totalCurrent < 100 ? 1 : 0;
    const invalid = result.isShortCircuit ? '⚠️ curto' : null;
    document.getElementById('statVoltage').textContent = `${(pwr?.voltageTop ?? 0).toFixed(1)} V`;
    document.getElementById('statCurrent').textContent = invalid ?? `${result.totalCurrent.toFixed(digits)} mA`;
    document.getElementById('statPower').textContent = invalid ?? `${result.totalPower.toFixed(digits)} mW`;
    document.getElementById('statCount').textContent = this.components.length;

    // Update status badge
    const worst = ['danger', 'warn', 'info'].find(level => result.logs.some(l => l.level === level));
    document.getElementById('statusBadge').className = `status-badge ${worst ?? ''}`;
    document.getElementById('statusText').textContent =
      result.isShortCircuit ? 'CURTO-CIRCUITO!'
      : result.isOverload ? 'SOBRECARGA!'
      : worst === 'danger' ? 'Componente queimado'
      : worst === 'warn' ? 'Atenção'
      : worst === 'info' ? 'Desligado'
      : 'Circuito Normal';

    // Update Logs
    const logBox = document.getElementById('diagnosticLogs');
    logBox.innerHTML = '';
    const logs = result.logs.length > 0 ? result.logs : [{ level: 'info', text: '✅ Nenhum problema encontrado.' }];
    logs.forEach(({ level, text }) => {
      const div = document.createElement('div');
      div.className = `log-item ${level}`;
      div.textContent = text;
      logBox.appendChild(div);
    });

    this.updateMultimeterUI();
    this.refreshInspectorReadings();
  }

  updateMultimeterUI() {
    const name = id => this.breadboard.describePin(id);
    const red = document.getElementById('probeRedStatus');
    const black = document.getElementById('probeBlackStatus');
    red.textContent = `Ponta Vermelha (+): ${this.probeRedPin ? name(this.probeRedPin) : 'nenhuma'}`;
    black.textContent = `Ponta Preta (COM): ${this.probeBlackPin ? name(this.probeBlackPin) : 'GND'}`;
    red.classList.toggle('active', this.activeProbe === 'red');
    black.classList.toggle('active', this.activeProbe === 'black');

    const val = this.probeRedPin ? this.simulator.measureVoltage(this.probeRedPin, this.probeBlackPin) : 0;
    document.getElementById('multimeterLcd').textContent = `${val.toFixed(3).replace('-0.000', '0.000')} V`;
  }

  /** Simulated values shown in the inspector, by data-reading name. */
  getReadings(comp) {
    switch (comp.type) {
      case 'resistor':
        return {
          drop: `${comp.voltageDrop.toFixed(2)} V`,
          current: mA(comp.current),
          power: `${(comp.voltageDrop * comp.current * 1000).toFixed(0)} mW`
        };
      case 'led':
        return {
          state: comp.isBurnt ? '💥 QUEIMADO' : comp.brightness > 0 ? '💡 Aceso' : '⚪ Apagado',
          current: mA(comp.current)
        };
      case 'potentiometer':
        return {
          ratio: `${Math.round(comp.ratio * 100)}%`,
          r1: kOhm(comp.getEffectiveResistance1()),
          r2: kOhm(comp.getEffectiveResistance2())
        };
      case 'ldr':
        return { light: `${Math.round(comp.lightLevel * 100)}%`, r: kOhm(comp.getResistance()), current: mA(comp.current) };
      case 'buzzer':
        return { state: comp.isActive ? '🔔 Tocando' : '🔕 Silencioso', current: mA(comp.current) };
      case 'transistor_npn':
        return {
          state: comp.isConducting ? '✅ Conduzindo' : '⛔ Cortado',
          current: mA(comp.current),
          base: `${(comp.baseCurrent * 1000).toFixed(3)} mA`
        };
      default:
        return {};
    }
  }

  /** Updates only the numbers, keeping the inputs (and their focus/drag) intact. */
  refreshInspectorReadings() {
    const comp = this.selectedComponent;
    if (!comp) return;
    document.getElementById('selectedCompTitle').textContent = comp.name;
    const details = document.getElementById('selectedCompDetails');
    for (const [name, value] of Object.entries(this.getReadings(comp))) {
      const el = details.querySelector(`[data-reading="${name}"]`);
      if (el) el.textContent = value;
    }
    const replace = document.getElementById('btnReplaceLed');
    if (replace) replace.hidden = !comp.isBurnt;
    const bands = document.getElementById('resistorBands');
    if (bands) this.renderResistorBands(bands, comp.resistance);
  }

  renderResistorBands(container, resistance) {
    container.innerHTML = getResistorBands(resistance)
      .map(b => `<div class="color-band" style="background-color: ${b.color};" title="${b.name}"></div>`)
      .join('');
  }

  updateInspectorUI() {
    const comp = this.selectedComponent;
    const title = document.getElementById('selectedCompTitle');
    const badge = document.getElementById('selectedCompBadge');
    const details = document.getElementById('selectedCompDetails');

    if (!comp) {
      title.textContent = 'Nenhum Selecionado';
      badge.textContent = 'Clique no circuito';
      details.innerHTML = 'Selecione qualquer resistor, LED, botão ou potenciômetro para ajustar seus parâmetros ou interagir.';
      return;
    }

    title.textContent = comp.name;
    badge.textContent = comp.type.toUpperCase();

    let html = '';

    if (comp.type === 'resistor') {
      html = `
        <div class="prop-group">
          <label class="prop-label">Resistência (Ohms):</label>
          <input type="number" class="prop-input" id="propResistorVal" value="${comp.resistance}" min="1" step="10">
        </div>
        <div class="prop-group" style="margin-top: 8px;">
          <label class="prop-label">Código de Cores (4 faixas):</label>
          <div class="resistor-band-preview" id="resistorBands"></div>
        </div>
        <div style="font-size: 11px; margin-top: 8px; color: var(--text-muted);">
          Queda de Tensão: <b data-reading="drop"></b><br>
          Corrente: <b data-reading="current"></b><br>
          Potência: <b data-reading="power"></b> (Máx: 250 mW)
        </div>
      `;
    } else if (comp.type === 'led') {
      html = `
        <div class="prop-group">
          <label class="prop-label">Cor do LED:</label>
          <select class="prop-input" id="propLedColor">
            ${Object.keys(LED_COLORS).map(k => `<option value="${k}" ${k === comp.color ? 'selected' : ''}>${LED_COLORS[k].name}</option>`).join('')}
          </select>
        </div>
        <div style="font-size: 11px; margin-top: 8px; color: var(--text-muted);">
          Estado: <b data-reading="state"></b><br>
          Corrente: <b data-reading="current"></b> (Máx: 30 mA)
        </div>
        <button class="btn btn-primary" id="btnReplaceLed" style="width: 100%; margin-top: 8px; justify-content: center;" hidden>🔧 Trocar LED queimado</button>
      `;
    } else if (comp.type === 'potentiometer') {
      html = `
        <div class="prop-group">
          <label class="prop-label">Giro do Potenciômetro (<span data-reading="ratio"></span>):</label>
          <div class="slider-group">
            <input type="range" class="slider" id="propPotRatio" min="0" max="1" step="0.01" value="${comp.ratio}">
          </div>
        </div>
        <div style="font-size: 11px; margin-top: 8px; color: var(--text-muted);">
          R1 (T1-Wiper): <b data-reading="r1"></b><br>
          R2 (Wiper-T2): <b data-reading="r2"></b>
        </div>
      `;
    } else if (comp.type === 'ldr') {
      html = `
        <div class="prop-group">
          <label class="prop-label">Luz Ambiente (<span data-reading="light"></span>):</label>
          <div class="slider-group">
            <input type="range" class="slider" id="propLdrLight" min="0" max="1" step="0.01" value="${comp.lightLevel}">
          </div>
        </div>
        <div style="font-size: 11px; margin-top: 8px; color: var(--text-muted);">
          Resistência Atual: <b data-reading="r"></b><br>
          Corrente: <b data-reading="current"></b>
        </div>
      `;
    } else if (comp.type === 'button') {
      html = `
        <button class="btn btn-primary" id="btnInspectPress" style="width: 100%; justify-content: center;">
          ${comp.isPressed ? '🔓 Soltar Botão' : '🔒 Travar Pressionado'}
        </button>
        <div style="font-size: 11px; margin-top: 8px; color: var(--text-muted);">Na protoboard, o botão só conduz enquanto você o mantém pressionado.</div>
      `;
    } else if (comp.type === 'buzzer') {
      html = `
        <div style="font-size: 11px; color: var(--text-muted);">
          Estado: <b data-reading="state"></b><br>
          Corrente: <b data-reading="current"></b>
        </div>
      `;
    } else if (comp.type === 'transistor_npn') {
      html = `
        <div style="font-size: 11px; color: var(--text-muted);">
          Estado: <b data-reading="state"></b><br>
          Corrente de coletor: <b data-reading="current"></b><br>
          Corrente de base: <b data-reading="base"></b>
        </div>
      `;
    }

    // Pin connections list
    html += `
      <div style="margin-top: 12px; border-top: 1px solid var(--border-color); padding-top: 8px;">
        <span class="prop-label">Conexões nos Furos:</span>
        <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #38bdf8; margin-top: 4px;">
          ${comp.pins.map(p => `${p.name}: <b>${this.breadboard.describePin(p.pinId)}</b>`).join('<br>')}
        </div>
      </div>
    `;

    details.innerHTML = html;
    this.refreshInspectorReadings();

    // Attach Inspector Event Handlers
    const resInput = document.getElementById('propResistorVal');
    if (resInput) {
      // 'change', not 'input': typing 4700 would go through 4Ω and burn the LED
      resInput.addEventListener('change', (e) => {
        const ohms = parseFloat(e.target.value);
        if (ohms >= 1) comp.setResistance(ohms);
        e.target.value = comp.resistance;
        this.onCircuitEdited();
        this.runSimulation();
      });
    }

    const ledSelect = document.getElementById('propLedColor');
    if (ledSelect) {
      ledSelect.addEventListener('change', (e) => {
        comp.setColor(e.target.value);
        this.onCircuitEdited();
        this.runSimulation();
      });
    }

    document.getElementById('btnReplaceLed')?.addEventListener('click', () => {
      comp.isBurnt = false;
      this.runSimulation();
    });

    const potSlider = document.getElementById('propPotRatio');
    if (potSlider) {
      potSlider.addEventListener('input', (e) => {
        comp.setRatio(parseFloat(e.target.value));
        this.runSimulation();
      });
    }

    const ldrSlider = document.getElementById('propLdrLight');
    if (ldrSlider) {
      ldrSlider.addEventListener('input', (e) => {
        comp.setLightLevel(parseFloat(e.target.value));
        this.runSimulation();
      });
    }

    const btnPress = document.getElementById('btnInspectPress');
    if (btnPress) {
      btnPress.addEventListener('click', () => {
        comp.toggle();
        this.runSimulation();
        this.updateInspectorUI();
      });
    }
  }

  // --- RENDER LOOP ---
  loop() {
    this.draw();
    requestAnimationFrame(this.loop);
  }

  draw() {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const height = this.canvas.height / (window.devicePixelRatio || 1);

    this.ctx.save();
    this.ctx.clearRect(0, 0, width, height);

    // Apply Pan & Zoom
    this.ctx.translate(this.panX, this.panY);
    this.ctx.scale(this.zoom, this.zoom);

    // 1. Draw Breadboard MB-102 Base Body
    this.drawBreadboardBody();

    // 2. Draw Highlighted Pin/Group on Hover
    if (this.hoveredPin) {
      this.drawPinHighlight(this.hoveredPin);
    }

    // 3. Draw All Holes / Pins
    this.drawBreadboardHoles();

    // 4. Draw Components
    this.components.forEach(comp => {
      const isSel = (comp === this.selectedComponent);
      comp.draw(this.ctx, this.breadboard, isSel);
    });

    // 5. Draw Active Wire Preview
    if (this.activeTool === 'wire' && this.wireStartPin && this.hoveredPin) {
      const p1 = this.breadboard.getPin(this.wireStartPin);
      const p2 = this.hoveredPin;
      if (p1 && p2) {
        this.ctx.save();
        this.ctx.strokeStyle = this.wireColor;
        this.ctx.lineWidth = 3;
        this.ctx.setLineDash([5, 5]);
        this.ctx.beginPath();
        this.ctx.moveTo(p1.x, p1.y);
        this.ctx.lineTo(p2.x, p2.y);
        this.ctx.stroke();
        this.ctx.restore();
      }
    }

    // 6. Draw Multimeter Probes
    if (this.multimeterActive) {
      this.drawMultimeterProbes();
    }

    if (this.hoveredPin) this.drawPinTooltip(this.hoveredPin);

    this.ctx.restore();
  }

  drawBreadboardBody() {
    const dim = this.breadboard.getDimensions();
    const x = 0;
    const y = 0;
    const w = dim.width;
    const h = dim.height;

    // Outer plastic body with rounded corners
    this.ctx.save();
    this.ctx.fillStyle = '#f8fafc'; // Clean white/ivory breadboard plastic
    this.ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    this.ctx.shadowBlur = 25;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, 14);
    this.ctx.fill();
    this.ctx.shadowBlur = 0;

    // Border groove
    this.ctx.strokeStyle = '#cbd5e1';
    this.ctx.lineWidth = 2;
    this.ctx.stroke();

    // Central trough / divider (between E and F)
    const upperY = this.breadboard.margin.top + 2 * this.breadboard.pitch + this.breadboard.powerRailOffset + 4 * this.breadboard.pitch;
    const dividerY = upperY + 9;
    this.ctx.fillStyle = '#cbd5e1';
    this.ctx.fillRect(this.breadboard.margin.left - 15, dividerY, (this.breadboard.cols - 1) * this.breadboard.pitch + 30, 4);

    // Power Rail Lines (Red for +, Blue for -)
    const topMinusY = this.breadboard.margin.top;
    const topPlusY = this.breadboard.margin.top + this.breadboard.pitch;
    const botPlusY = this.breadboard.getPin('BP_PLUS_3').y;
    const botMinusY = this.breadboard.getPin('BP_MINUS_3').y;

    const railStartX = this.breadboard.margin.left - 10;
    const railEndX = this.breadboard.margin.left + (this.breadboard.cols - 1) * this.breadboard.pitch + 10;

    this.ctx.lineWidth = 1.8;

    // Top Rails
    this.ctx.strokeStyle = '#3b82f6'; // Top Blue -
    this.ctx.beginPath();
    this.ctx.moveTo(railStartX, topMinusY);
    this.ctx.lineTo(railEndX, topMinusY);
    this.ctx.stroke();

    this.ctx.strokeStyle = '#ef4444'; // Top Red +
    this.ctx.beginPath();
    this.ctx.moveTo(railStartX, topPlusY);
    this.ctx.lineTo(railEndX, topPlusY);
    this.ctx.stroke();

    // Bottom Rails
    this.ctx.strokeStyle = '#ef4444'; // Bottom Red +
    this.ctx.beginPath();
    this.ctx.moveTo(railStartX, botPlusY);
    this.ctx.lineTo(railEndX, botPlusY);
    this.ctx.stroke();

    this.ctx.strokeStyle = '#3b82f6'; // Bottom Blue -
    this.ctx.beginPath();
    this.ctx.moveTo(railStartX, botMinusY);
    this.ctx.lineTo(railEndX, botMinusY);
    this.ctx.stroke();

    // Column Numbers (1, 5, 10, 15... 60, 63)
    this.ctx.fillStyle = '#64748b';
    this.ctx.font = 'bold 9px monospace';
    this.ctx.textAlign = 'center';

    for (let c = 1; c <= this.breadboard.cols; c++) {
      if (c === 1 || c % 5 === 0 || c === 63) {
        const pin = this.breadboard.getPin(`a${c}`);
        if (pin) {
          this.ctx.fillText(c.toString(), pin.x, pin.y - 12);
          const pinJ = this.breadboard.getPin(`j${c}`);
          if (pinJ) {
            this.ctx.fillText(c.toString(), pinJ.x, pinJ.y + 18);
          }
        }
      }
    }

    // Row Letters (a,b,c,d,e,f,g,h,i,j)
    const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    rows.forEach(r => {
      const pinLeft = this.breadboard.getPin(`${r}1`);
      const pinRight = this.breadboard.getPin(`${r}63`);
      if (pinLeft && pinRight) {
        this.ctx.fillText(r.toUpperCase(), pinLeft.x - 22, pinLeft.y + 3);
        this.ctx.fillText(r.toUpperCase(), pinRight.x + 22, pinRight.y + 3);
      }
    });

    // Branding Silk
    this.ctx.fillStyle = '#475569';
    this.ctx.font = 'bold 12px sans-serif';
    this.ctx.fillText('MB-102 Solderless Breadboard (830 Holes)', w / 2, h - 12);

    this.ctx.restore();
  }

  drawBreadboardHoles() {
    this.ctx.save();

    for (const pin of this.breadboard.pins.values()) {
      // Outer square hole border
      this.ctx.fillStyle = '#e2e8f0';
      this.ctx.fillRect(pin.x - 4, pin.y - 4, 8, 8);

      // Inner contact clip hole
      this.ctx.fillStyle = '#0f172a';
      this.ctx.fillRect(pin.x - 2, pin.y - 2, 4, 4);
    }

    this.ctx.restore();
  }

  drawPinHighlight(pin) {
    this.ctx.save();
    
    // Highlight all pins in the same electrical node/group!
    const groupPins = this.breadboard.getGroupPins(pin.group);
    
    this.ctx.fillStyle = 'rgba(6, 182, 212, 0.35)';
    this.ctx.strokeStyle = '#06b6d4';
    this.ctx.lineWidth = 1.5;

    for (const pinId of groupPins) {
      const p = this.breadboard.getPin(pinId);
      if (p) {
        this.ctx.beginPath();
        this.ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.stroke();
      }
    }

    this.ctx.restore();
  }

  drawPinTooltip(pin) {
    this.ctx.save();
    const text = pin.type === 'terminal' ? pin.id.toUpperCase() : `${pin.label} col ${pin.col}`;
    this.ctx.fillStyle = '#0f172a';
    this.ctx.strokeStyle = '#38bdf8';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.roundRect(pin.x - 28, pin.y - 32, 56, 18, 4);
    this.ctx.fill();
    this.ctx.stroke();

    this.ctx.fillStyle = '#ffffff';
    this.ctx.font = 'bold 10px monospace';
    this.ctx.textAlign = 'center';
    this.ctx.fillText(text, pin.x, pin.y - 20);

    this.ctx.restore();
  }

  drawMultimeterProbes() {
    this.ctx.save();

    if (this.probeRedPin) {
      const p = this.breadboard.getPin(this.probeRedPin);
      if (p) {
        this.ctx.fillStyle = '#ef4444';
        this.ctx.beginPath();
        this.ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.strokeStyle = '#fff';
        this.ctx.lineWidth = 2;
        this.ctx.stroke();

        this.ctx.fillStyle = '#fff';
        this.ctx.font = 'bold 10px sans-serif';
        this.ctx.textAlign = 'center';
        this.ctx.fillText('+', p.x, p.y + 3.5);
      }
    }

    if (this.probeBlackPin) {
      const p = this.breadboard.getPin(this.probeBlackPin);
      if (p) {
        this.ctx.fillStyle = '#18181b';
        this.ctx.beginPath();
        this.ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.strokeStyle = '#94a3b8';
        this.ctx.lineWidth = 2;
        this.ctx.stroke();

        this.ctx.fillStyle = '#fff';
        this.ctx.font = 'bold 10px sans-serif';
        this.ctx.textAlign = 'center';
        this.ctx.fillText('-', p.x, p.y + 3.5);
      }
    }

    this.ctx.restore();
  }
}

// Instantiate and attach to window
window.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
