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
  getResistorColorBands
} from './engine/components.js';
import { SAMPLE_CIRCUITS } from './engine/circuits.js';

class App {
  constructor() {
    this.canvas = document.getElementById('circuitCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.container = document.getElementById('canvasContainer');

    this.breadboard = new BreadboardModel();
    this.audioEngine = new AudioEngine();
    this.simulator = new CircuitSimulator(this.breadboard, this.audioEngine);

    this.components = [];
    this.selectedComponent = null;
    this.activeTool = null; // 'wire', 'resistor', 'led', etc.
    this.wireColor = '#ef4444';
    this.wireStartPin = null;

    // Multimeter State
    this.multimeterActive = false;
    this.probeRedPin = null;
    this.probeBlackPin = null;

    // Viewport Transform (Zoom & Pan)
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.isPanning = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;

    // Interaction State
    this.hoveredPin = null;
    this.hoveredComponent = null;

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

    // Center breadboard initially
    const dim = this.breadboard.getDimensions();
    this.panX = Math.max(20, (rect.width - dim.width) / 2);
    this.panY = Math.max(20, (rect.height - dim.height) / 2);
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
        const newPwr = new PowerModuleComponent();
        this.components.unshift(newPwr);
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
      this.runSimulation();
    });

    // Clear Board
    document.getElementById('btnClearBoard').addEventListener('click', () => {
      if (confirm('Deseja limpar todos os componentes da protoboard?')) {
        this.components = [new PowerModuleComponent()];
        this.selectedComponent = null;
        this.wireStartPin = null;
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
    document.getElementById('btnResetZoom').addEventListener('click', () => {
      this.zoom = 1.0;
      this.initCanvasSize();
    });

    document.getElementById('btnRotateSelected').addEventListener('click', () => this.rotateSelected());
    document.getElementById('btnDeleteSelected').addEventListener('click', () => this.deleteSelected());

    // Multimeter button
    const btnMulti = document.getElementById('btnMultimeterMode');
    btnMulti.addEventListener('click', () => {
      this.multimeterActive = !this.multimeterActive;
      btnMulti.classList.toggle('btn-primary', this.multimeterActive);
      this.setHint(this.multimeterActive ? '📟 Modo Multímetro: Clique em um furo da protoboard para medir a voltagem.' : '');
      this.switchTab('tabMultimeter');
    });

    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tabId = btn.getAttribute('data-tab');
        this.switchTab(tabId);
      });
    });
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

    // Update physical assembly guide
    document.getElementById('guideCircuitTitle').textContent = preset.title;
    document.getElementById('guideCircuitDesc').textContent = preset.description;
    
    const stepList = document.getElementById('guideStepList');
    stepList.innerHTML = '';
    preset.steps.forEach(step => {
      const div = document.createElement('div');
      div.className = 'step-item';
      div.innerHTML = step.replace(/(E\d+|D\d+|C\d+|B\d+|A\d+|\(\+\)|\(\-\)|220Ω|330Ω|10kΩ)/g, '<b>$1</b>');
      stepList.appendChild(div);
    });

    document.getElementById('selectCircuitPreset').value = presetId;
    this.updatePowerButtonUI();
    this.runSimulation();
    this.updateInspectorUI();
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

    // Canvas Mouse Events
    this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
    this.canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
    window.addEventListener('mouseup', (e) => this.onMouseUp(e));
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
        this.multimeterActive = false;
        document.getElementById('btnMultimeterMode').classList.remove('btn-primary');
        this.wireStartPin = null;
        this.setHint('');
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

  onMouseDown(e) {
    const { x, y } = this.screenToWorld(e.clientX, e.clientY);

    // Pan with Middle Click or Right Click or Space
    if (e.button === 1 || e.button === 2 || e.spaceKey) {
      this.isPanning = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      return;
    }

    // Audio Click FX
    this.audioEngine.playClick();

    // 1. Multimeter Probe Placement
    if (this.multimeterActive) {
      const pin = this.breadboard.findNearestPin(x, y, 16);
      if (pin) {
        if (e.button === 0) {
          this.probeRedPin = pin.id;
          document.getElementById('probeRedStatus').textContent = `Ponta Vermelha (+): ${pin.label} (${pin.id})`;
        } else {
          this.probeBlackPin = pin.id;
          document.getElementById('probeBlackStatus').textContent = `Ponta Preta (COM): ${pin.label} (${pin.id})`;
        }
        this.updateMultimeterUI();
      }
      return;
    }

    // 2. Active Tool Insertion (Component or Wire)
    if (this.activeTool) {
      const pin = this.breadboard.findNearestPin(x, y, 16);
      if (pin) {
        this.handleToolPlacement(pin);
      }
      return;
    }

    // 3. Interactive Component Clicks (Button toggle, Potentiometer, Power Module)
    const clickedComp = this.findComponentAt(x, y);
    if (clickedComp) {
      this.selectedComponent = clickedComp;
      this.updateInspectorUI();

      if (clickedComp.type === 'button') {
        clickedComp.toggle();
        this.runSimulation();
      } else if (clickedComp.type === 'power_module') {
        clickedComp.togglePower();
        this.updatePowerButtonUI();
        this.runSimulation();
      }
      return;
    }

    // Check if clicked near a pin to select connected component or clear selection
    this.selectedComponent = null;
    this.updateInspectorUI();
  }

  onMouseMove(e) {
    if (this.isPanning) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.panX += dx;
      this.panY += dy;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      return;
    }

    const { x, y } = this.screenToWorld(e.clientX, e.clientY);
    this.hoveredPin = this.breadboard.findNearestPin(x, y, 16);
    this.hoveredComponent = this.findComponentAt(x, y);
  }

  onMouseUp(e) {
    this.isPanning = false;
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
      if (!this.wireStartPin) {
        this.wireStartPin = pin.id;
        this.setHint(`🧶 Conectando Fio Jumper: Ponta 1 fixada no pino ${pin.id}. Clique no segundo pino para finalizar.`);
      } else {
        if (this.wireStartPin !== pin.id) {
          const wire = new WireComponent(this.wireColor);
          wire.pins[0].pinId = this.wireStartPin;
          wire.pins[1].pinId = pin.id;
          this.components.push(wire);
          this.selectedComponent = wire;
          this.wireStartPin = null;
          this.runSimulation();
          this.updateInspectorUI();
          this.setHint(`✅ Fio Jumper conectado com sucesso!`);
        }
      }
      return;
    }

    let comp = null;
    const col = pin.col || 10;
    const row = pin.row || 'e';

    if (this.activeTool === 'resistor') {
      const val = parseInt(this.activeToolProps.val) || 220;
      comp = new ResistorComponent(val);
      // Place horizontally spanning 5 holes
      const nextCol = Math.min(63, col + 5);
      comp.pins[0].pinId = pin.id;
      comp.pins[1].pinId = `${row}${nextCol}`;
    } else if (this.activeTool === 'led') {
      const color = this.activeToolProps.color || 'red';
      comp = new LedComponent(color);
      const nextCol = Math.min(63, col + 1);
      comp.pins[0].pinId = pin.id; // Anode
      comp.pins[1].pinId = `${row}${nextCol}`; // Cathode
    } else if (this.activeTool === 'button') {
      comp = new PushButtonComponent();
      const nextCol = Math.min(63, col + 2);
      comp.pins[0].pinId = `d${col}`;
      comp.pins[1].pinId = `c${col}`;
      comp.pins[2].pinId = `d${nextCol}`;
      comp.pins[3].pinId = `c${nextCol}`;
    } else if (this.activeTool === 'potentiometer') {
      comp = new PotentiometerComponent(10000);
      comp.pins[0].pinId = `${row}${col}`;
      comp.pins[1].pinId = `${row}${Math.min(63, col + 1)}`;
      comp.pins[2].pinId = `${row}${Math.min(63, col + 2)}`;
    } else if (this.activeTool === 'ldr') {
      comp = new LdrComponent();
      comp.pins[0].pinId = pin.id;
      comp.pins[1].pinId = `${row}${Math.min(63, col + 2)}`;
    } else if (this.activeTool === 'buzzer') {
      comp = new BuzzerComponent();
      comp.pins[0].pinId = pin.id;
      comp.pins[1].pinId = `${row}${Math.min(63, col + 2)}`;
    } else if (this.activeTool === 'transistor_npn') {
      comp = new TransistorNpnComponent();
      comp.pins[0].pinId = `${row}${col}`; // C
      comp.pins[1].pinId = `${row}${Math.min(63, col + 1)}`; // B
      comp.pins[2].pinId = `${row}${Math.min(63, col + 2)}`; // E
    } else if (this.activeTool === 'power_module') {
      comp = new PowerModuleComponent();
      this.components = this.components.filter(c => c.type !== 'power_module');
    }

    if (comp) {
      this.components.push(comp);
      this.selectedComponent = comp;
      this.setTool(null);
      this.runSimulation();
      this.updateInspectorUI();
    }
  }

  findComponentAt(x, y) {
    for (let i = this.components.length - 1; i >= 0; i--) {
      const comp = this.components[i];
      for (const pinRef of comp.pins) {
        const bPin = this.breadboard.getPin(pinRef.pinId);
        if (bPin && Math.hypot(bPin.x - x, bPin.y - y) < 14) {
          return comp;
        }
      }
    }
    return null;
  }

  rotateSelected() {
    if (!this.selectedComponent) return;
    const comp = this.selectedComponent;
    
    // Swap pin orientations (e.g. swap anode/cathode or rotate vertically)
    if (comp.pins.length >= 2) {
      const p0 = comp.pins[0].pinId;
      const p1 = comp.pins[1].pinId;
      comp.pins[0].pinId = p1;
      comp.pins[1].pinId = p0;
      this.runSimulation();
      this.updateInspectorUI();
    }
  }

  deleteSelected() {
    if (!this.selectedComponent) return;
    this.components = this.components.filter(c => c !== this.selectedComponent);
    this.selectedComponent = null;
    this.runSimulation();
    this.updateInspectorUI();
  }

  runSimulation() {
    const result = this.simulator.step(this.components);

    // Update telemetry
    document.getElementById('statVoltage').textContent = `${(this.components.find(c => c.type === 'power_module')?.voltageTop || 5.0).toFixed(1)} V`;
    document.getElementById('statCurrent').textContent = `${result.totalCurrent} mA`;
    document.getElementById('statPower').textContent = `${result.totalPower} mW`;
    document.getElementById('statCount').textContent = this.components.length;

    // Update status badge
    const badge = document.getElementById('statusBadge');
    const text = document.getElementById('statusText');

    if (result.isShortCircuit) {
      badge.className = 'status-badge danger';
      text.textContent = '⚠️ CURTO-CIRCUITO!';
    } else {
      badge.className = 'status-badge';
      text.textContent = 'Circuito Normal';
    }

    // Update Logs
    const logBox = document.getElementById('diagnosticLogs');
    if (result.logs.length > 0) {
      logBox.innerHTML = '';
      result.logs.forEach(l => {
        const div = document.createElement('div');
        div.className = `log-item ${result.isShortCircuit ? 'danger' : 'warn'}`;
        div.textContent = l;
        logBox.appendChild(div);
      });
    }

    this.updateMultimeterUI();
  }

  updateMultimeterUI() {
    const lcd = document.getElementById('multimeterLcd');
    if (!this.probeRedPin) {
      lcd.textContent = '0.000 V';
      return;
    }
    const val = this.simulator.measureVoltage(this.probeRedPin, this.probeBlackPin);
    lcd.textContent = `${val.toFixed(3)} V`;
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
      const bands = getResistorColorBands(comp.resistance);
      html = `
        <div class="prop-group">
          <label class="prop-label">Resistência (Ohms):</label>
          <input type="number" class="prop-input" id="propResistorVal" value="${comp.resistance}" min="1" step="10">
        </div>
        <div class="prop-group" style="margin-top: 8px;">
          <label class="prop-label">Código de Cores (4 faixas):</label>
          <div class="resistor-band-preview">
            ${bands.map(b => `<div class="color-band" style="background-color: ${b};"></div>`).join('')}
          </div>
        </div>
        <div style="font-size: 11px; margin-top: 8px; color: var(--text-muted);">
          ⚡ Queda de Tensão: <b>${(comp.voltageDrop || 0).toFixed(2)}V</b> | Corrente: <b>${((comp.current || 0) * 1000).toFixed(1)}mA</b>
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
          Estado: <b>${comp.isBurnt ? '💥 QUEIMADO' : comp.brightness > 0.05 ? '💡 Acesol' : '⚪ Apagado'}</b><br>
          Corrente: <b>${((comp.current || 0) * 1000).toFixed(1)} mA</b> (Máx: 30mA)
        </div>
      `;
    } else if (comp.type === 'potentiometer') {
      html = `
        <div class="prop-group">
          <label class="prop-label">Giro do Potenciômetro (${Math.round(comp.ratio * 100)}%):</label>
          <div class="slider-group">
            <input type="range" class="slider" id="propPotRatio" min="0" max="1" step="0.01" value="${comp.ratio}">
          </div>
        </div>
        <div style="font-size: 11px; margin-top: 8px; color: var(--text-muted);">
          R1 (T1-Wiper): <b>${(comp.getEffectiveResistance1() / 1000).toFixed(2)} kΩ</b><br>
          R2 (Wiper-T2): <b>${(comp.getEffectiveResistance2() / 1000).toFixed(2)} kΩ</b>
        </div>
      `;
    } else if (comp.type === 'ldr') {
      html = `
        <div class="prop-group">
          <label class="prop-label">Luz Ambiente (${Math.round(comp.lightLevel * 100)}%):</label>
          <div class="slider-group">
            <input type="range" class="slider" id="propLdrLight" min="0" max="1" step="0.01" value="${comp.lightLevel}">
          </div>
        </div>
        <div style="font-size: 11px; margin-top: 8px; color: var(--text-muted);">
          Resistência Atual: <b>${(comp.getResistance() / 1000).toFixed(1)} kΩ</b>
        </div>
      `;
    } else if (comp.type === 'button') {
      html = `
        <button class="btn btn-primary" id="btnInspectPress" style="width: 100%; justify-content: center;">
          ${comp.isPressed ? '🔓 Soltar Botão' : '🔘 Pressionar Botão'}
        </button>
      `;
    }

    // Pin connections list
    html += `
      <div style="margin-top: 12px; border-top: 1px solid var(--border-color); padding-top: 8px;">
        <span class="prop-label">Conexões nos Furos:</span>
        <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #38bdf8; margin-top: 4px;">
          ${comp.pins.map(p => `${p.name}: <b>${p.pinId || 'Livre'}</b>`).join('<br>')}
        </div>
      </div>
    `;

    details.innerHTML = html;

    // Attach Inspector Event Handlers
    const resInput = document.getElementById('propResistorVal');
    if (resInput) {
      resInput.addEventListener('input', (e) => {
        comp.setResistance(parseFloat(e.target.value) || 220);
        this.runSimulation();
        this.updateInspectorUI();
      });
    }

    const ledSelect = document.getElementById('propLedColor');
    if (ledSelect) {
      ledSelect.addEventListener('change', (e) => {
        comp.setColor(e.target.value);
        this.runSimulation();
        this.updateInspectorUI();
      });
    }

    const potSlider = document.getElementById('propPotRatio');
    if (potSlider) {
      potSlider.addEventListener('input', (e) => {
        comp.setRatio(parseFloat(e.target.value));
        this.runSimulation();
        this.updateInspectorUI();
      });
    }

    const ldrSlider = document.getElementById('propLdrLight');
    if (ldrSlider) {
      ldrSlider.addEventListener('input', (e) => {
        comp.setLightLevel(parseFloat(e.target.value));
        this.runSimulation();
        this.updateInspectorUI();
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
    const botPlusY = this.breadboard.getPin('BP_PLUS_1')?.y || (h - 60);
    const botMinusY = this.breadboard.getPin('BP_MINUS_1')?.y || (h - 40);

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

    // Draw coordinate tooltip
    this.ctx.fillStyle = '#0f172a';
    this.ctx.strokeStyle = '#38bdf8';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.roundRect(pin.x - 24, pin.y - 32, 48, 18, 4);
    this.ctx.fill();
    this.ctx.stroke();

    this.ctx.fillStyle = '#ffffff';
    this.ctx.font = 'bold 10px monospace';
    this.ctx.textAlign = 'center';
    this.ctx.fillText(pin.id, pin.x, pin.y - 20);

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
