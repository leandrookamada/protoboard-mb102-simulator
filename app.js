/**
 * Application controller: three work areas (breadboard, bench and schematic)
 * sharing the same canvas, tools, inspector and simulation engine.
 */

import { BreadboardModel } from './engine/breadboard.js';
import { BenchSurface, SchematicSurface } from './engine/surface.js';
import { AudioEngine } from './engine/audio.js';
import { CircuitSimulator } from './engine/simulator.js';
import { WireComponent, assignLabels, createComponent } from './engine/components.js';
import { SAMPLE_CIRCUITS, BENCH_CIRCUITS, SCHEMATIC_CIRCUITS } from './engine/circuits.js';
import { buildAssemblySteps, buildBenchSteps, buildCalculations } from './engine/guide.js';
import { CurrentFlow, ParticleSystem } from './engine/effects.js';
import {
  FLEXIBLE_TYPES,
  chooseBend,
  findFollowers,
  findOccupant,
  flipComponent,
  moveComponent,
  moveFree,
  moveFreeLeg,
  moveLeg,
  planFreePlacement,
  planPlacement,
  rotateFree
} from './engine/placement.js';
import { Inspector } from './ui/inspector.js';
import { renderPalette, renderWireColors } from './ui/palette.js';

const DRAG_THRESHOLD = 6; // screen pixels before a press becomes a drag
const LEAVE_TIME = 0.25; // s, fade-out of removed parts
const $ = id => document.getElementById(id);

const MODES = {
  breadboard: {
    createSurface: () => new BreadboardModel(),
    circuits: SAMPLE_CIRCUITS,
    hint: '💡 Clique em um componente à esquerda e depois na protoboard. Arraste peças ou pernas para mover.',
    guideTab: '📝 Guia Físico',
    guideTitle: 'Montagem na Protoboard Real',
    guideDesc: 'Passo a passo do circuito que está na tela, nos mesmos furos da sua protoboard física MB-102.',
    flowColor: '#fde047'
  },
  bench: {
    createSurface: () => new BenchSurface(),
    circuits: BENCH_CIRCUITS,
    hint: '🔧 Sem protoboard: encoste a perna de uma peça na de outra e elas se ligam. Gire com R.',
    guideTab: '📝 Guia Físico',
    guideTitle: 'Montagem sem Protoboard',
    guideDesc: 'Quais pernas unir para repetir na mão o circuito que está na tela.',
    flowColor: '#fde047'
  },
  schematic: {
    createSurface: () => new SchematicSurface(),
    circuits: SCHEMATIC_CIRCUITS,
    hint: '📐 Arraste a partir de um terminal para puxar um fio até outro. Gire o símbolo com R.',
    guideTab: '📐 Cálculos',
    guideTitle: 'Cálculos do Circuito',
    guideDesc: 'Tensão (U), corrente (I) e potência (P) em cada componente.',
    flowColor: '#f59e0b'
  }
};

/** Everything that belongs to one work area and survives switching to another. */
class Workspace {
  constructor(mode, audioEngine) {
    this.mode = mode;
    this.surface = MODES[mode].createSurface();
    this.simulator = new CircuitSimulator(this.surface, audioEngine);
    this.components = [];
    this.leaving = []; // removed parts still fading out: { comp, t }
    this.selectedComponent = null;
    this.preset = null; // example currently shown, until the user edits it
    this.probeRedPin = null;
    this.probeBlackPin = null; // null = GND
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.result = null;
    this.particles = new ParticleSystem();
    this.flow = new CurrentFlow();
    this.joints = new Set(); // connected points, to highlight new ones
  }
}

class App {
  constructor() {
    this.canvas = $('circuitCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.container = $('canvasContainer');
    this.audioEngine = new AudioEngine();

    this.workspaces = {};
    this.activeTool = null; // 'wire', 'resistor', 'led', etc.
    this.activeToolProps = {};
    this.wireColor = '#ef4444';
    this.wireStartPin = null;
    this.multimeterActive = false;
    this.activeProbe = 'red';
    this.showFlow = true;
    this.hoveredPin = null;
    this.gesture = null; // pointer press in progress: pan, component or wire
    this.lastFrame = performance.now();

    this.inspector = new Inspector({
      onEdit: () => { this.onCircuitEdited(); this.runSimulation(); },
      onAdjust: () => { this.updatePowerButtonUI(); this.runSimulation(); },
      describePin: id => this.describePin(id),
      showsWireColor: () => this.mode !== 'schematic'
    });

    this.initUI();
    this.initEvents();
    this.setMode('breadboard');

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ----------------------------------------------------
  // WORK AREAS
  // ----------------------------------------------------
  get mode() { return this.ws.mode; }
  get surface() { return this.ws.surface; }
  get components() { return this.ws.components; }
  set components(list) { this.ws.components = list; }
  get selectedComponent() { return this.ws.selectedComponent; }
  get isFree() { return this.surface.sharesPoints; }

  setMode(mode) {
    if (this.ws?.mode === mode) return;
    this.setTool(null);
    if (this.multimeterActive) this.setMultimeter(false);
    this.gesture = null;
    this.hoveredPin = null;

    const isNew = !this.workspaces[mode];
    if (isNew) this.workspaces[mode] = new Workspace(mode, this.audioEngine);
    this.ws = this.workspaces[mode];
    const conf = MODES[mode];

    document.body.dataset.mode = mode;
    document.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
      b.setAttribute('aria-pressed', b.dataset.mode === mode);
    });
    $('btnRotateSelected').textContent = this.isFree ? '🔄 Girar (R)' : '🔄 Inverter (R)';
    $('guideTabBtn').textContent = conf.guideTab;
    renderPalette($('palette'), mode, (item, button) => {
      this.setTool(item.tool, item);
      button.classList.add('active');
    });

    const select = $('selectCircuitPreset');
    select.innerHTML = '<option value="">📂 Carregar Circuito de Exemplo...</option>';
    conf.circuits.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.title} (${c.difficulty})`;
      select.appendChild(opt);
    });

    this.resizeCanvas();
    if (isNew) {
      this.loadPresetCircuit(conf.circuits[0].id);
    } else {
      select.value = this.ws.preset?.id ?? '';
      this.updateGuideUI();
      this.updatePowerButtonUI();
      this.runSimulation();
      this.inspector.show(this.selectedComponent);
    }
    this.setHint(conf.hint);
  }

  describePin(pinId) {
    if (!this.isFree) return this.surface.describePin(pinId);
    const others = this.components.filter(c => c !== this.selectedComponent && c.pins.some(p => p.pinId === pinId));
    if (others.length === 0) return this.surface.probePoint(pinId, this.components) === pinId ? 'solto' : 'fio';
    return others.map(c => c.label ?? (c.type === 'ground' ? 'terra' : 'fio')).join(', ');
  }

  resizeCanvas() {
    const rect = this.container.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.viewWidth = rect.width;
    this.viewHeight = rect.height;
    this.canvas.width = rect.width * this.dpr;
    this.canvas.height = rect.height * this.dpr;
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;
    this.fitView();
  }

  /** Shows the whole breadboard, or everything drawn on a free surface. */
  fitView() {
    let box;
    if (this.isFree) {
      const pins = this.components.flatMap(c => c.pins.map(p => this.surface.getPin(p.pinId)));
      const xs = pins.map(p => p.x);
      const ys = pins.map(p => p.y);
      const pad = this.surface.pitch * 4;
      box = pins.length === 0
        ? { x: -300, y: -200, w: 600, h: 400 }
        : { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
    } else {
      const { width, height } = this.surface.getDimensions();
      box = { x: 0, y: 0, w: width, h: height };
    }
    const margin = 20;
    const bottom = this.isFree ? 60 : margin; // keep clear of the floating buttons
    const w = this.viewWidth - margin * 2;
    const h = this.viewHeight - margin - bottom;
    this.ws.zoom = Math.max(0.4, Math.min(this.isFree ? 1.8 : 1.5, w / box.w, h / box.h));
    this.ws.panX = Math.max(margin, margin + (w - box.w * this.ws.zoom) / 2) - box.x * this.ws.zoom;
    this.ws.panY = Math.max(margin, margin + (h - box.h * this.ws.zoom) / 2) - box.y * this.ws.zoom;
  }

  // ----------------------------------------------------
  // UI
  // ----------------------------------------------------
  initUI() {
    document.querySelectorAll('.mode-btn').forEach(b => b.addEventListener('click', () => this.setMode(b.dataset.mode)));

    $('selectCircuitPreset').addEventListener('change', (e) => {
      if (e.target.value) this.loadPresetCircuit(e.target.value);
    });

    $('btnPowerSwitch').addEventListener('click', () => {
      const sources = this.powerSources();
      if (sources.length) {
        const turnOn = !sources.some(s => s.isOn);
        sources.forEach((s) => { s.isOn = turnOn; });
      } else if (!this.isFree) {
        this.components.unshift(this.createPowerModule());
        this.onCircuitEdited();
      }
      this.updatePowerButtonUI();
      this.runSimulation();
    });

    $('selectVoltage').addEventListener('change', (e) => {
      const val = parseFloat(e.target.value);
      this.powerSources().forEach((pm) => {
        pm.voltageTop = val;
        pm.voltageBottom = val;
      });
      this.updatePowerButtonUI();
      this.updateGuideUI();
      this.runSimulation();
    });

    $('btnClearBoard').addEventListener('click', () => {
      if (!confirm('Deseja remover todos os componentes?')) return;
      this.components.forEach(c => this.fadeOut(c));
      this.components = this.isFree ? [] : [this.createPowerModule()];
      this.select(null);
      this.wireStartPin = null;
      if (this.isFree) this.fitView();
      this.onCircuitEdited();
      this.updatePowerButtonUI();
      this.runSimulation();
    });

    renderWireColors($('wireColorPicker'), (hex) => {
      this.wireColor = hex;
      this.setTool('wire');
    });
    $('btnToolWire').addEventListener('click', () => this.setTool(this.activeTool === 'wire' ? null : 'wire'));

    $('btnFlow').addEventListener('click', () => {
      this.showFlow = !this.showFlow;
      $('btnFlow').classList.toggle('btn-primary', this.showFlow);
      $('btnFlow').setAttribute('aria-pressed', this.showFlow);
    });
    $('btnZoomIn').addEventListener('click', () => this.adjustZoom(0.15));
    $('btnZoomOut').addEventListener('click', () => this.adjustZoom(-0.15));
    $('btnResetZoom').addEventListener('click', () => this.fitView());
    $('btnRotateSelected').addEventListener('click', () => this.rotateSelected());
    $('btnDeleteSelected').addEventListener('click', () => this.deleteSelected());

    $('btnMultimeterMode').addEventListener('click', () => {
      this.setMultimeter(!this.multimeterActive);
      this.switchTab('tabMultimeter');
    });
    $('probeRedStatus').addEventListener('click', () => this.selectProbe('red'));
    $('probeBlackStatus').addEventListener('click', () => this.selectProbe('black'));

    document.querySelectorAll('.tab-btn').forEach(btn => btn.addEventListener('click', () => this.switchTab(btn.dataset.tab)));
  }

  powerSources() {
    return this.components.filter(c => c.type === 'power_module' || c.type === 'battery');
  }

  createPowerModule() {
    const pwr = createComponent('power_module');
    const volts = parseFloat($('selectVoltage').value);
    pwr.voltageTop = volts;
    pwr.voltageBottom = volts;
    return pwr;
  }

  setMultimeter(active) {
    if (active) this.setTool(null);
    this.multimeterActive = active;
    $('btnMultimeterMode').classList.toggle('btn-primary', active);
    this.setHint(active ? '📟 Clique em um ponto para a ponta vermelha. Botão direito (ou a ponta preta no painel) posiciona o COM.' : '');
  }

  selectProbe(probe) {
    this.activeProbe = probe;
    if (!this.multimeterActive) this.setMultimeter(true);
    this.updateMultimeterUI();
  }

  placeProbe(probe, pin) {
    if (probe === 'red') this.ws.probeRedPin = pin.id;
    else this.ws.probeBlackPin = pin.id;
    this.ws.particles.ring(pin.x, pin.y, probe === 'red' ? '#ef4444' : '#94a3b8');
    this.updateMultimeterUI();
  }

  switchTab(tabId) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.toggle('active', c.id === tabId));
  }

  setHint(text) {
    const hint = $('floatingHint');
    hint.style.display = text ? 'flex' : 'none';
    hint.querySelector('span').textContent = text;
  }

  setTool(tool, props = {}) {
    if (tool && this.multimeterActive) this.setMultimeter(false);
    this.activeTool = tool;
    this.activeToolProps = props;
    this.wireStartPin = null;
    this.preview = null;

    document.querySelectorAll('.tool-item').forEach(i => i.classList.remove('active'));
    $('btnToolWire').classList.toggle('active', tool === 'wire');

    if (tool === 'wire') this.setHint('🧶 Clique no ponto inicial do fio e depois no final. Esc cancela.');
    else if (tool) this.setHint(this.isFree
      ? '🔧 Clique onde quer colocar. Sobre uma perna existente, a peça já entra ligada nela.'
      : '🔧 Clique no furo da protoboard onde deseja conectar o componente.');
    else this.setHint('');
  }

  select(comp) {
    this.ws.selectedComponent = comp;
    this.inspector.show(comp);
  }

  loadPresetCircuit(presetId) {
    const preset = MODES[this.mode].circuits.find(c => c.id === presetId);
    if (!preset) return;

    this.components = preset.load();
    this.ws.leaving = [];
    this.wireStartPin = null;
    if (this.isFree) {
      assignLabels(this.components);
    } else {
      // Keep the voltage the user chose
      const volts = parseFloat($('selectVoltage').value);
      this.powerSources().forEach((pm) => {
        pm.voltageTop = volts;
        pm.voltageBottom = volts;
      });
    }
    // Parts drop in one after the other
    this.components.forEach((c, i) => { c.anim.appear = -0.35 * i; });
    this.ws.preset = preset;
    this.ws.probeRedPin = null;
    this.ws.probeBlackPin = null;
    if (this.isFree) this.fitView();
    this.ws.joints = this.currentJoints();

    this.updateGuideUI();
    $('selectCircuitPreset').value = presetId;
    this.updatePowerButtonUI();
    this.runSimulation();
    this.select(null);
  }

  /** Call after any change to which components exist or where they are. */
  onCircuitEdited() {
    this.ws.preset = null;
    $('selectCircuitPreset').value = '';
    if (this.isFree) assignLabels(this.components);
    this.updateGuideUI();
  }

  updateGuideUI() {
    const conf = MODES[this.mode];
    const { preset } = this.ws;
    $('guideCircuitTitle').textContent = preset?.title ?? conf.guideTitle;
    $('guideCircuitDesc').textContent = preset?.description ?? conf.guideDesc;
    $('calcPanel').hidden = this.mode !== 'schematic';

    const stepList = $('guideStepList');
    stepList.innerHTML = '';
    if (this.mode === 'schematic') return; // the calculations are filled by runSimulation

    const build = this.mode === 'bench' ? buildBenchSteps : buildAssemblySteps;
    const steps = build(this.surface, this.components, preset?.tip);
    if (steps.length === 0) steps.push('Coloque componentes ou escolha um exemplo no topo para gerar o passo a passo.');
    steps.forEach((step, i) => {
      const div = document.createElement('div');
      div.className = 'step-item';
      div.innerHTML = `${i + 1}. ${step}`;
      stepList.appendChild(div);
    });
  }

  updateCalculations() {
    if (this.mode !== 'schematic') return;
    const { table, equivalent } = buildCalculations(this.components);
    $('calcRows').innerHTML = table.length
      ? table.map(r => `<tr><th>${r.label}<small>${r.value}</small></th><td>${r.u}</td><td>${r.i}</td><td>${r.p}</td></tr>`).join('')
      : '<tr><td colspan="4">Desenhe um circuito com fonte e resistores.</td></tr>';
    $('calcEquivalent').innerHTML = equivalent ?? '';
  }

  updatePowerButtonUI() {
    const sources = this.powerSources();
    const isOn = sources.some(s => s.isOn);
    $('btnPowerSwitch').classList.toggle('off', !isOn);
    $('powerIcon').textContent = isOn ? '⚡' : '🔌';
    $('powerText').textContent = isOn ? (this.isFree ? 'LIGADO' : `${sources[0].voltageTop}V ATIVO`) : 'DESLIGADO';
  }

  // ----------------------------------------------------
  // INPUT
  // ----------------------------------------------------
  initEvents() {
    window.addEventListener('resize', () => this.resizeCanvas());

    // Canvas pointer events (mouse, pen and touch)
    this.canvas.addEventListener('pointerdown', e => this.onPointerDown(e));
    this.canvas.addEventListener('pointermove', e => this.onPointerMove(e));
    this.canvas.addEventListener('pointerup', () => this.onPointerUp());
    this.canvas.addEventListener('pointercancel', () => this.onPointerUp());
    this.canvas.addEventListener('pointerleave', () => { if (!this.gesture) this.hoveredPin = null; });
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.canvas.addEventListener('wheel', e => this.onWheel(e), { passive: false });

    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Delete' || e.key === 'Backspace') this.deleteSelected();
      else if (e.key === 'r' || e.key === 'R') this.rotateSelected();
      else if (e.key === 'Escape') {
        this.setTool(null);
        this.setMultimeter(false);
      }
    });
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.ws.panX) / this.ws.zoom,
      y: (clientY - rect.top - this.ws.panY) / this.ws.zoom
    };
  }

  onPointerDown(e) {
    if (this.gesture) return; // ignore extra fingers/buttons
    const { x, y } = this.screenToWorld(e.clientX, e.clientY);
    const pin = this.surface.findNearestPin(x, y, 16);
    this.canvas.setPointerCapture(e.pointerId);
    this.hoveredPin = pin;
    this.audioEngine.playClick();

    // 1. Multimeter (left = selected probe, right = black)
    if (this.multimeterActive && pin && e.button !== 1) {
      this.placeProbe(e.button === 2 ? 'black' : this.activeProbe, pin);
      return;
    }

    // 2. Insert a component or wire
    if (this.activeTool && pin && e.button === 0) {
      this.handleToolPlacement(pin);
      return;
    }

    const idle = e.button === 0 && !this.activeTool && !this.multimeterActive;
    const comp = idle ? this.findComponentAt(x, y) : null;
    const base = { startX: e.clientX, startY: e.clientY, dragging: false };

    // 3. Schematic: pulling from a terminal draws a wire
    if (idle && this.mode === 'schematic') {
      const terminal = this.findTerminalAt(x, y);
      if (terminal) {
        this.gesture = { ...base, type: 'wire', from: terminal.pin.id, comp: terminal.comp };
        this.select(terminal.comp);
        return;
      }
    }

    // 4. Empty area, or middle/right button: pan
    if (!comp) {
      this.gesture = { type: 'pan', lastX: e.clientX, lastY: e.clientY };
      if (idle) this.select(null);
      return;
    }

    // 5. Component: select, operate and start a possible drag
    if (comp.type === 'power_module') {
      if (comp.isOnSwitch(this.surface, x, y)) {
        comp.togglePower();
        this.updatePowerButtonUI();
        this.runSimulation();
      }
      this.select(comp);
      return;
    }
    this.gesture = {
      ...base,
      type: 'component',
      comp,
      startWorld: { x, y },
      originPinIds: comp.pins.map(p => p.pinId),
      followers: this.isFree ? findFollowers(this.components, comp) : [],
      legIndex: this.findLegAt(comp, x, y),
      wasPressed: comp.isPressed
    };
    if (comp.momentary) {
      comp.isPressed = true;
      this.runSimulation();
    }
    this.select(comp);
  }

  onPointerMove(e) {
    const { x, y } = this.screenToWorld(e.clientX, e.clientY);
    this.hoveredPin = this.surface.findNearestPin(x, y, 16);
    const g = this.gesture;

    if (!g) {
      const idle = !this.activeTool && !this.multimeterActive;
      this.canvas.style.cursor = !idle ? 'crosshair'
        : this.mode === 'schematic' && this.findTerminalAt(x, y) ? 'crosshair'
        : this.findComponentAt(x, y) ? 'pointer' : 'grab';
      return;
    }

    if (g.type === 'pan') {
      this.ws.panX += e.clientX - g.lastX;
      this.ws.panY += e.clientY - g.lastY;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      return;
    }

    if (!g.dragging) {
      if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < DRAG_THRESHOLD) return;
      g.dragging = true;
      if (g.type === 'wire') return;
      this.canvas.style.cursor = 'grabbing';
      g.comp.isDragging = true;
      if (g.comp.momentary) g.comp.isPressed = g.wasPressed;
    }
    if (g.type === 'wire') return; // the preview is drawn from hoveredPin

    // Only the drawing follows the drag; the circuit is simulated again on release,
    // so passing over other points can't burn anything
    const dx = x - g.startWorld.x;
    const dy = y - g.startWorld.y;
    if (g.legIndex >= 0) {
      if (!this.hoveredPin) return;
      if (this.isFree) moveFreeLeg(g.comp, g.legIndex, this.hoveredPin.id);
      else moveLeg(this.components, g.comp, g.legIndex, this.hoveredPin.id);
    } else if (this.isFree) {
      moveFree(this.surface, this.components, g.comp, g.originPinIds, g.followers, dx, dy);
    } else {
      moveComponent(this.surface, this.components, g.comp, g.originPinIds, dx, dy);
    }
  }

  onPointerUp() {
    const g = this.gesture;
    this.gesture = null;
    if (!g || g.type === 'pan') return;

    if (g.type === 'wire') {
      if (g.dragging && this.hoveredPin) this.addWire(g.from, this.hoveredPin.id);
      return;
    }

    g.comp.isDragging = false;
    if (g.comp.momentary) g.comp.isPressed = g.wasPressed;
    else if (g.comp.type === 'switch' && !g.dragging) g.comp.toggle();

    if (g.comp.pins.some((p, i) => p.pinId !== g.originPinIds[i])) {
      this.removeCollapsedWires();
      this.onCircuitEdited();
      this.audioEngine.playClick();
    }
    this.runSimulation();
    this.inspector.show(this.selectedComponent);
  }

  onWheel(e) {
    e.preventDefault();
    this.adjustZoom(e.deltaY < 0 ? 0.1 : -0.1, e.clientX, e.clientY);
  }

  adjustZoom(delta, clientX = null, clientY = null) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX === null ? rect.width / 2 : clientX - rect.left;
    const y = clientY === null ? rect.height / 2 : clientY - rect.top;
    const old = this.ws.zoom;
    this.ws.zoom = Math.max(0.4, Math.min(2.5, old + delta));
    this.ws.panX = x - (x - this.ws.panX) * (this.ws.zoom / old);
    this.ws.panY = y - (y - this.ws.panY) * (this.ws.zoom / old);
  }

  /** Closest component under the point; the one drawn on top wins ties. */
  findComponentAt(x, y) {
    let best = null;
    let bestDist = 12;
    for (const comp of this.components) {
      const dist = comp.distanceTo(this.surface, x, y);
      if (dist <= bestDist) {
        best = comp;
        bestDist = dist;
      }
    }
    return best;
  }

  /** Terminal of a symbol (not of a wire) under the point. */
  findTerminalAt(x, y) {
    for (const comp of this.components) {
      if (comp.type === 'wire') continue;
      for (const { pinId } of comp.pins) {
        const pin = this.surface.getPin(pinId);
        if (Math.hypot(pin.x - x, pin.y - y) <= 9) return { comp, pin };
      }
    }
    return null;
  }

  /** Leg under the point that can be moved by itself, or -1 to move the whole component. */
  findLegAt(comp, x, y) {
    const flexible = this.mode === 'schematic' ? comp.type === 'wire' : FLEXIBLE_TYPES.has(comp.type);
    if (!flexible) return -1;
    // On short components the legs overlap the body, so only their outer part counts
    const [a, b] = comp.legs(this.surface);
    const reach = Math.min(9, Math.hypot(a.x - b.x, a.y - b.y) * 0.3);
    return [a, b].findIndex(p => Math.hypot(p.x - x, p.y - y) <= reach);
  }

  // ----------------------------------------------------
  // EDITING
  // ----------------------------------------------------
  planTool(pin) {
    return this.isFree
      ? planFreePlacement(this.surface, this.components, this.activeTool, pin)
      : planPlacement(this.surface, this.components, this.activeTool, pin);
  }

  handleToolPlacement(pin) {
    if (this.activeTool === 'wire') {
      this.handleWireClick(pin);
      return;
    }

    let comp;
    if (this.activeTool === 'power_module') {
      comp = this.createPowerModule();
      this.components = this.components.filter(c => c.type !== 'power_module');
    } else {
      const plan = this.planTool(pin);
      if (plan.error) {
        this.setHint(`⚠️ ${plan.error}`);
        return;
      }
      comp = createComponent(this.activeTool, this.activeToolProps);
      plan.pinIds.forEach((id, i) => comp.setPinConnection(i, id));
    }

    this.components.push(comp);
    this.setTool(null);
    this.onCircuitEdited();
    this.updatePowerButtonUI();
    this.runSimulation();
    this.select(comp);
  }

  handleWireClick(pin) {
    if (!this.isFree && findOccupant(this.components, pin.id)) {
      this.setHint(`⚠️ O furo ${this.surface.describePin(pin.id)} já está ocupado. Use outro da mesma coluna.`);
      return;
    }
    if (!this.wireStartPin) {
      this.wireStartPin = pin.id;
      this.setHint(this.isFree
        ? '🧶 Clique no próximo ponto. Em uma área vazia o fio continua; em um terminal ou fio, termina.'
        : `🧶 Ponta 1 em ${this.surface.describePin(pin.id)}. Clique no segundo furo para finalizar.`);
      return;
    }
    if (this.wireStartPin === pin.id) return;

    const lands = this.surface.probePoint(pin.id, this.components) !== pin.id || findOccupant(this.components, pin.id);
    this.addWire(this.wireStartPin, pin.id);
    // On paper, a wire that ends nowhere keeps going from there
    this.wireStartPin = this.mode === 'schematic' && !lands ? pin.id : null;
    if (!this.wireStartPin) this.setHint('✅ Fio conectado! Clique para começar outro, ou Esc para sair.');
  }

  addWire(fromId, toId) {
    if (fromId === toId) return;
    const wire = new WireComponent(this.wireColor);
    wire.setPinConnection(0, fromId);
    wire.setPinConnection(1, toId);
    if (this.mode === 'schematic') wire.bend = chooseBend(this.surface, this.components, fromId, toId);
    this.components.push(wire);
    this.onCircuitEdited();
    this.runSimulation();
    this.select(wire);
  }

  removeCollapsedWires() {
    this.components = this.components.filter(c => c.type !== 'wire' || c.pins[0].pinId !== c.pins[1].pinId);
    if (!this.components.includes(this.selectedComponent)) this.select(null);
  }

  rotateSelected() {
    const comp = this.selectedComponent;
    if (!comp || this.gesture) return;
    if (this.isFree) {
      if (!rotateFree(this.surface, this.components, comp)) return;
      this.removeCollapsedWires();
    } else {
      flipComponent(comp);
    }
    this.onCircuitEdited();
    this.runSimulation();
    this.inspector.show(this.selectedComponent);
  }

  deleteSelected() {
    const comp = this.selectedComponent;
    if (!comp) return;
    this.gesture = null;
    this.fadeOut(comp);
    this.components = this.components.filter(c => c !== comp);
    this.select(null);
    this.onCircuitEdited();
    this.updatePowerButtonUI();
    this.runSimulation();
  }

  fadeOut(comp) {
    comp.isDragging = false;
    this.ws.leaving.push({ comp, t: 0 });
  }

  // ----------------------------------------------------
  // SIMULATION
  // ----------------------------------------------------
  currentJoints() {
    if (!this.isFree) return new Set();
    return new Set(this.surface.getJunctions(this.components).filter(j => j.count > 1).map(j => j.pin.id));
  }

  runSimulation() {
    const { ws, components } = this;
    this.surface.prepare(components);
    const burntBefore = new Set(components.filter(c => c.isBurnt));
    const result = ws.simulator.step(components);
    ws.result = result;

    for (const c of components) {
      if (!c.isBurnt || burntBefore.has(c)) continue;
      const { x, y } = c.center(this.surface);
      ws.particles.burn(x, y);
      c.smokeUntil = performance.now() + 3500;
    }
    // Pulse on the points that have just been joined
    const joints = this.currentJoints();
    for (const id of joints) {
      if (ws.joints.has(id)) continue;
      const { x, y } = this.surface.getPin(id);
      ws.particles.ring(x, y);
    }
    ws.joints = joints;

    this.updateTelemetry(result);
    this.updateCalculations();
    this.updateMultimeterUI();
    this.inspector.refresh();
  }

  updateTelemetry(result) {
    const on = this.powerSources().filter(s => s.isOn);
    const digits = result.totalCurrent < 100 ? 1 : 0;
    const short = result.isShortCircuit ? '⚠️ curto' : null;
    $('statVoltage').textContent = on.length > 1 ? `${on.length} fontes` : `${(on[0]?.voltageTop ?? on[0]?.voltage ?? 0).toFixed(1)} V`;
    $('statCurrentLabel').textContent = on.length > 1 ? 'Maior Corrente' : 'Corrente Total';
    $('statCurrent').textContent = short ?? `${result.totalCurrent.toFixed(digits)} mA`;
    $('statPower').textContent = short ?? `${result.totalPower.toFixed(digits)} mW`;
    $('statCount').textContent = this.components.length;

    const has = level => result.logs.some(l => l.level === level);
    const [text, style] =
      result.status === 'short' ? ['CURTO-CIRCUITO!', 'danger']
      : result.status === 'overload' ? ['SOBRECARGA!', 'danger']
      : has('danger') ? ['Componente queimado', 'danger']
      : has('warn') ? ['Atenção', 'warn']
      : result.status === 'off' ? ['Desligado', 'info']
      : result.status === 'open' ? ['Circuito aberto', 'info']
      : ['Circuito Normal', ''];
    $('statusBadge').className = `status-badge ${style}`;
    $('statusText').textContent = text;

    const logBox = $('diagnosticLogs');
    logBox.innerHTML = '';
    const logs = result.logs.length > 0 ? result.logs : [{ level: 'info', text: '✅ Nenhum problema encontrado.' }];
    logs.forEach(({ level, text: message }) => {
      const div = document.createElement('div');
      div.className = `log-item ${level}`;
      div.textContent = message;
      logBox.appendChild(div);
    });
  }

  updateMultimeterUI() {
    const { probeRedPin, probeBlackPin, simulator } = this.ws;
    const name = (id) => {
      if (!this.isFree) return this.surface.describePin(id);
      const comp = findOccupant(this.components, id);
      return comp ? `${comp.label ?? 'fio'} (${comp.pins.find(p => p.pinId === id).name})` : 'ponto do circuito';
    };
    const red = $('probeRedStatus');
    const black = $('probeBlackStatus');
    red.textContent = `Ponta Vermelha (+): ${probeRedPin ? name(probeRedPin) : 'nenhuma'}`;
    black.textContent = `Ponta Preta (COM): ${probeBlackPin ? name(probeBlackPin) : this.isFree ? 'negativo da fonte' : 'GND'}`;
    red.classList.toggle('active', this.activeProbe === 'red');
    black.classList.toggle('active', this.activeProbe === 'black');

    const val = probeRedPin ? simulator.measureVoltage(probeRedPin, probeBlackPin) : 0;
    $('multimeterLcd').textContent = `${val.toFixed(3).replace('-0.000', '0.000')} V`;
  }

  // ----------------------------------------------------
  // RENDER LOOP
  // ----------------------------------------------------
  loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000)); // a background tab must not jump ahead
    this.lastFrame = now;
    this.animate(dt, now);
    this.draw(dt);
    requestAnimationFrame(this.loop);
  }

  animate(dt, now) {
    const { ws } = this;
    ws.components.forEach(c => c.animate(dt, this.surface));
    ws.leaving.forEach((l) => { l.t += dt / LEAVE_TIME; });
    ws.leaving = ws.leaving.filter(l => l.t < 1);

    // Continuous effects, with probability proportional to the frame time
    const chance = rate => Math.random() < rate * dt;
    for (const c of ws.components) {
      if (c.isBurnt && c.smokeUntil > now && chance(9)) {
        const { x, y } = c.center(this.surface);
        ws.particles.smoke(x, y);
      } else if (c.isShorted) {
        const { x, y } = c.center(this.surface);
        if (chance(14)) ws.particles.sparks(x, y, 3);
        if (chance(5)) ws.particles.smoke(x, y);
      } else if (c.type === 'resistor' && this.mode !== 'schematic' && c.anim.heat > 1 && chance(4)) {
        const { x, y } = c.center(this.surface);
        ws.particles.smoke(x, y);
      }
    }
    ws.particles.update(dt);
  }

  draw(dt) {
    const { ctx, ws, surface } = this;
    const conf = MODES[this.mode];
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.viewWidth, this.viewHeight);
    ctx.translate(ws.panX, ws.panY);
    ctx.scale(ws.zoom, ws.zoom);

    const visible = { x: -ws.panX / ws.zoom, y: -ws.panY / ws.zoom, w: this.viewWidth / ws.zoom, h: this.viewHeight / ws.zoom };
    surface.drawBackground(ctx, visible, ws.zoom * this.dpr);
    if (this.hoveredPin && (!this.isFree || this.activeTool || this.multimeterActive || this.gesture?.type === 'wire')) {
      surface.drawHighlight(ctx, this.hoveredPin);
    }

    // The part being dragged goes on top
    const ordered = [...ws.components].sort((a, b) => Boolean(a.isDragging) - Boolean(b.isDragging));
    ordered.forEach((comp) => {
      if (comp.anim.appear > 0) surface.drawComponent(ctx, comp, comp === ws.selectedComponent);
    });
    surface.drawJunctions(ctx, ws.components.filter(c => c.anim.appear > 0.5));

    ws.leaving.forEach(({ comp, t }) => {
      ctx.save();
      const c = comp.center(surface);
      ctx.globalAlpha = 1 - t;
      ctx.translate(c.x, c.y);
      ctx.scale(1 - 0.4 * t, 1 - 0.4 * t);
      ctx.translate(-c.x, -c.y);
      surface.drawComponent(ctx, comp, false);
      ctx.restore();
    });

    if (this.showFlow && !this.gesture?.dragging) this.drawFlow(ctx, dt, conf.flowColor);
    this.drawPreview(ctx);
    if (this.multimeterActive) this.drawProbes(ctx);
    ws.particles.draw(ctx);
    if (this.hoveredPin) this.drawTooltip(ctx, this.hoveredPin);
  }

  drawFlow(ctx, dt, color) {
    const settled = this.ws.components.filter(c => c.anim.appear > 0.9);
    const flows = settled
      .filter(c => c.type !== 'ammeter' && c.type !== 'voltmeter') // dots would hide the display
      .flatMap(c => c.getFlows(this.surface).map((f, i) => ({ ...f, key: `${c.id}:${i}` })));
    if (settled.length === this.ws.components.length) flows.push(...(this.ws.result?.stripFlows ?? []));
    this.ws.flow.draw(ctx, flows, dt, color);
  }

  /** Translucent part or wire where it would be placed. */
  drawPreview(ctx) {
    const pin = this.hoveredPin;
    if (!pin) return;

    const wireFrom = this.gesture?.type === 'wire' && this.gesture.dragging ? this.gesture.from
      : this.activeTool === 'wire' ? this.wireStartPin : null;
    if (wireFrom) {
      if (wireFrom === pin.id) return;
      const wire = new WireComponent(this.wireColor);
      wire.setPinConnection(0, wireFrom);
      wire.setPinConnection(1, pin.id);
      if (this.mode === 'schematic') wire.bend = chooseBend(this.surface, this.components, wireFrom, pin.id);
      ctx.save();
      ctx.globalAlpha = 0.55;
      this.surface.drawComponent(ctx, wire, false);
      ctx.restore();
      return;
    }

    if (!this.activeTool || this.activeTool === 'wire' || this.activeTool === 'power_module') return;
    const plan = this.planTool(pin);
    if (plan.error) return;
    if (!this.preview) this.preview = createComponent(this.activeTool, this.activeToolProps);
    plan.pinIds.forEach((id, i) => this.preview.setPinConnection(i, id));
    this.preview.animate(1 / 60, this.surface);
    this.preview.anim.appear = 1;
    ctx.save();
    ctx.globalAlpha = 0.5;
    this.surface.drawComponent(ctx, this.preview, false);
    ctx.restore();
  }

  drawTooltip(ctx, pin) {
    const text = this.surface.getTooltip(pin);
    if (!text) return;
    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(pin.x - 28, pin.y - 32, 56, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(text, pin.x, pin.y - 20);
    ctx.restore();
  }

  drawProbes(ctx) {
    const probes = [
      [this.ws.probeRedPin, '+', '#ef4444', '#ffffff'],
      [this.ws.probeBlackPin, '−', '#18181b', '#94a3b8']
    ];
    for (const [pinId, sign, fill, stroke] of probes) {
      if (!pinId) continue;
      const { x, y } = this.surface.getPin(pinId);
      ctx.save();
      // Probe handle, touching the point with its tip
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 10, y - 14);
      ctx.stroke();
      ctx.strokeStyle = fill;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x + 12, y - 17);
      ctx.lineTo(x + 30, y - 42);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sign, x, y + 0.5);
      ctx.restore();
    }
  }
}

// Modules run after the document is parsed
window.app = new App();
