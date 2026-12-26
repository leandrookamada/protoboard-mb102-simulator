/** Toolbox of each work area, with thumbnails drawn by the same code as the canvas. */

import { WIRE_COLORS, createComponent } from '../engine/components.js';
import { BenchSurface, SchematicSurface } from '../engine/surface.js';

const LEDS = [
  { tool: 'led', color: 'red', label: 'LED Vermelho' },
  { tool: 'led', color: 'green', label: 'LED Verde' },
  { tool: 'led', color: 'blue', label: 'LED Azul' },
  { tool: 'led', color: 'yellow', label: 'LED Amarelo' },
  { tool: 'led', color: 'white', label: 'LED Branco' }
];

const RESISTORS = [
  { tool: 'resistor', val: 220, label: '220 Ω (LEDs)' },
  { tool: 'resistor', val: 330, label: '330 Ω' },
  { tool: 'resistor', val: 1000, label: '1 kΩ' },
  { tool: 'resistor', val: 10000, label: '10 kΩ' }
];

const SENSORS = [
  { tool: 'button', label: 'Push-Button' },
  { tool: 'potentiometer', label: 'Potenciômetro 10k' },
  { tool: 'ldr', label: 'Sensor LDR' },
  { tool: 'transistor_npn', label: 'Transistor NPN' }
];

const METERS = [
  { tool: 'ammeter', label: 'Amperímetro' },
  { tool: 'voltmeter', label: 'Voltímetro' }
];

const PALETTES = {
  breadboard: [
    { title: '🔌 Alimentação & Som', items: [{ tool: 'power_module', label: 'Módulo Fonte MB-102' }, { tool: 'buzzer', label: 'Buzzer Sonoro' }] },
    { title: '💡 LEDs Coloridos (5mm)', items: LEDS },
    { title: '⚡ Resistores (1/4W)', items: RESISTORS },
    { title: '🕹️ Controles & Sensores', items: SENSORS }
  ],
  bench: [
    {
      title: '🔋 Baterias',
      items: [
        { tool: 'battery', voltage: 9, internal: 1.5, label: 'Bateria 9V' },
        { tool: 'battery', voltage: 1.5, internal: 0.3, label: 'Pilha 1,5V' }
      ]
    },
    { title: '💡 Luz & Som', items: [{ tool: 'lamp', label: 'Lâmpada 9V' }, { tool: 'buzzer', label: 'Buzzer Sonoro' }, ...LEDS] },
    { title: '⚡ Resistores (1/4W)', items: RESISTORS },
    { title: '🕹️ Controles & Sensores', items: [{ tool: 'switch', label: 'Chave' }, ...SENSORS] },
    { title: '📏 Medidores', items: METERS }
  ],
  schematic: [
    { title: '🔋 Fonte', items: [{ tool: 'battery', voltage: 9, label: 'Fonte / Bateria' }, { tool: 'ground', label: 'Terra (GND)' }] },
    { title: '⚡ Cargas', items: [{ tool: 'resistor', val: 100, label: 'Resistor' }, { tool: 'lamp', label: 'Lâmpada' }, { tool: 'led', color: 'red', label: 'LED' }, { tool: 'buzzer', label: 'Buzzer' }] },
    { title: '📏 Medidores', items: METERS },
    {
      title: '🕹️ Controles & Sensores',
      items: [
        { tool: 'switch', label: 'Chave' },
        { tool: 'switch', momentary: true, label: 'Botão (push)' },
        { tool: 'potentiometer', val: 1000, label: 'Potenciômetro' },
        { tool: 'ldr', label: 'LDR' },
        { tool: 'transistor_npn', label: 'Transistor NPN' }
      ]
    }
  ]
};

// Terminal positions of the thumbnails, in grid cells
const THUMB_POINTS = {
  button: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  potentiometer: [[-2, 0], [0, 0], [2, 0]],
  transistor_npn: [[-1, 0], [0, 0], [1, 0]],
  ground: [[0, -0.5]],
  battery: [[-3, 0], [3, 0]]
};
const SCHEMATIC_POINTS = {
  potentiometer: [[-2, 0], [0, -2], [2, 0]],
  transistor_npn: [[1, -2], [-1, 0], [1, 2]],
  battery: [[-2, 0], [2, 0]]
};

function drawThumbnail(canvas, item, mode) {
  const ratio = window.devicePixelRatio || 1;
  const [w, h] = [84, 40];
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.translate(w / 2, h / 2);

  if (item.tool === 'power_module') {
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔋', 0, 0);
    return;
  }
  const surface = mode === 'schematic' ? new SchematicSurface() : new BenchSurface();
  surface.showLabels = false;
  const comp = createComponent(item.tool, item);
  const points = (mode === 'schematic' && SCHEMATIC_POINTS[item.tool]) || THUMB_POINTS[item.tool] || [[-2, 0], [2, 0]];
  comp.anim.legs = points.map(([x, y]) => ({ x: x * surface.pitch, y: y * surface.pitch }));
  if (comp.type === 'led') comp.anim.glow = 0.35;

  const tall = mode === 'schematic' && item.tool === 'transistor_npn';
  const scale = tall ? 0.5 : mode === 'schematic' ? 0.8 : 0.72;
  ctx.scale(scale, scale);
  surface.drawComponent(ctx, comp, false);
}

export function renderPalette(container, mode, onPick) {
  container.innerHTML = '';
  for (const { title, items } of PALETTES[mode]) {
    const section = document.createElement('div');
    section.className = 'tool-section';
    const heading = document.createElement('div');
    heading.className = 'tool-section-title';
    heading.textContent = title;
    const grid = document.createElement('div');
    grid.className = 'tool-grid';

    for (const item of items) {
      const button = document.createElement('button');
      button.className = 'tool-item';
      button.dataset.tool = item.tool;
      if (item.color) button.dataset.color = item.color;
      if (item.val) button.dataset.val = item.val;
      const thumb = document.createElement('canvas');
      thumb.className = 'tool-item-thumb';
      drawThumbnail(thumb, item, mode);
      const label = document.createElement('span');
      label.className = 'tool-item-label';
      label.textContent = item.label;
      button.append(thumb, label);
      button.addEventListener('click', () => onPick(item, button));
      grid.append(button);
    }
    section.append(heading, grid);
    container.append(section);
  }
}

export function renderWireColors(container, onPick) {
  WIRE_COLORS.forEach(({ name, hex }, i) => {
    const swatch = document.createElement('button');
    swatch.className = `wire-color-swatch ${i === 0 ? 'active' : ''}`;
    swatch.style.backgroundColor = hex;
    swatch.dataset.color = hex;
    swatch.title = name;
    swatch.addEventListener('click', () => {
      container.querySelectorAll('.wire-color-swatch').forEach(s => s.classList.toggle('active', s === swatch));
      onPick(hex);
    });
    container.append(swatch);
  });
}
