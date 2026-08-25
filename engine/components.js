/**
 * Component Models and Graphic Renderers for MB-102 Electronics Kit
 */

// Resistor standard color codes (4-band)
export const RESISTOR_COLORS = [
  { val: 0, color: '#000000', name: 'Preto', mult: 1 },
  { val: 1, color: '#8B4513', name: 'Marrom', mult: 10 },
  { val: 2, color: '#FF0000', name: 'Vermelho', mult: 100 },
  { val: 3, color: '#FFA500', name: 'Laranja', mult: 1000 },
  { val: 4, color: '#FFFF00', name: 'Amarelo', mult: 10000 },
  { val: 5, color: '#008000', name: 'Verde', mult: 100000 },
  { val: 6, color: '#0000FF', name: 'Azul', mult: 1000000 },
  { val: 7, color: '#EE82EE', name: 'Violeta', mult: 10000000 },
  { val: 8, color: '#808080', name: 'Cinza', mult: 100000000 },
  { val: 9, color: '#FFFFFF', name: 'Branco', mult: 1000000000 },
];

export function getResistorColorBands(resistanceOhms) {
  let val = Math.round(resistanceOhms);
  if (val <= 0) val = 1;
  const str = val.toString();
  
  let d1 = 1, d2 = 0, multExp = 0;
  if (str.length === 1) {
    d1 = parseInt(str[0]);
    d2 = 0;
    multExp = -1; // 0.1
  } else {
    d1 = parseInt(str[0]);
    d2 = parseInt(str[1]);
    multExp = str.length - 2;
  }

  const band1 = RESISTOR_COLORS[d1] ? RESISTOR_COLORS[d1].color : '#8B4513';
  const band2 = RESISTOR_COLORS[d2] ? RESISTOR_COLORS[d2].color : '#000000';
  const band3 = (multExp >= 0 && multExp < RESISTOR_COLORS.length) 
    ? RESISTOR_COLORS[multExp].color 
    : '#8B4513';
  const bandGold = '#D4AF37'; // 5% tolerance

  return [band1, band2, band3, bandGold];
}

let componentIdCounter = 1;

export class Component {
  constructor(type, name) {
    this.id = `comp_${type}_${componentIdCounter++}`;
    this.type = type;
    this.name = name || type;
    this.pins = []; // array of { id, name, pinId (on breadboard), x, y }
    this.rotation = 0; // 0, 90, 180, 270
    this.x = 0;
    this.y = 0;
    this.isDragging = false;
    this.state = {};
  }

  getPins() {
    return this.pins;
  }

  getConnectedPin(pinIndex) {
    return this.pins[pinIndex] ? this.pins[pinIndex].pinId : null;
  }

  setPinConnection(pinIndex, breadboardPinId) {
    if (this.pins[pinIndex]) {
      this.pins[pinIndex].pinId = breadboardPinId;
    }
  }

  draw(ctx, isSelected = false) {
    // Subclasses implement
  }
}

// ----------------------------------------------------
// 1. MB-102 POWER SUPPLY MODULE
// ----------------------------------------------------
export class PowerModuleComponent extends Component {
  constructor() {
    super('power_module', 'Módulo de Alimentação MB-102');
    this.voltageTop = 5.0;    // 5.0, 3.3, or 0 (OFF)
    this.voltageBottom = 5.0; // 5.0, 3.3, or 0 (OFF)
    this.isOn = true;
    
    // Connects to top rails (+ and -) and bottom rails (+ and -) at column 1 (or any designated col)
    this.pins = [
      { id: 'tp_plus', name: 'Top VCC (+)', pinId: 'TP_PLUS_1', offsetCol: 0, isTop: true, polarity: '+' },
      { id: 'tp_minus', name: 'Top GND (-)', pinId: 'TP_MINUS_1', offsetCol: 0, isTop: true, polarity: '-' },
      { id: 'bp_plus', name: 'Bottom VCC (+)', pinId: 'BP_PLUS_1', offsetCol: 0, isTop: false, polarity: '+' },
      { id: 'bp_minus', name: 'Bottom GND (-)', pinId: 'BP_MINUS_1', offsetCol: 0, isTop: false, polarity: '-' },
    ];
  }

  togglePower() {
    this.isOn = !this.isOn;
  }

  draw(ctx, breadboard, isSelected) {
    const pTopPlus = breadboard.getPin(this.pins[0].pinId);
    const pBotMinus = breadboard.getPin(this.pins[3].pinId);
    if (!pTopPlus || !pBotMinus) return;

    const x = pTopPlus.x - 30;
    const y = pTopPlus.y - 25;
    const w = 55;
    const h = pBotMinus.y - pTopPlus.y + 45;

    ctx.save();
    
    // PCB Body
    ctx.fillStyle = '#0f381e'; // Classic green PCB
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#052e16';
    ctx.lineWidth = isSelected ? 3 : 2;
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Silk screen labels & details
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('MB-102', x + 8, y + 25);
    ctx.fillText('POWER', x + 9, y + 38);

    // USB / DC Jack representation
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x - 6, y + 50, 10, 20); // DC Jack
    ctx.fillStyle = '#475569';
    ctx.fillRect(x - 4, y + 54, 6, 12);

    // Power Switch Button
    const swX = x + 16;
    const swY = y + 80;
    ctx.fillStyle = this.isOn ? '#ef4444' : '#64748b'; // Red push button
    ctx.beginPath();
    ctx.arc(swX + 10, swY + 10, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Power Indicator LED
    ctx.fillStyle = this.isOn ? '#22c55e' : '#14532d';
    ctx.beginPath();
    ctx.arc(x + 26, y + 115, 4, 0, Math.PI * 2);
    ctx.fill();
    if (this.isOn) {
      ctx.shadowColor = '#4ade80';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#86efac';
      ctx.beginPath();
      ctx.arc(x + 26, y + 115, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Jumper voltage selectors text
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '8px sans-serif';
    ctx.fillText(`T:${this.voltageTop}V`, x + 6, y + 145);
    ctx.fillText(`B:${this.voltageBottom}V`, x + 6, y + 160);

    // Header Pins connection indicators
    this.pins.forEach(pin => {
      const bPin = breadboard.getPin(pin.pinId);
      if (bPin) {
        ctx.fillStyle = pin.polarity === '+' ? '#ef4444' : '#3b82f6';
        ctx.beginPath();
        ctx.arc(bPin.x, bPin.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    ctx.restore();
  }
}

// ----------------------------------------------------
// 2. RESISTOR
// ----------------------------------------------------
export class ResistorComponent extends Component {
  constructor(resistance = 220) {
    super('resistor', `Resistor ${resistance}Ω`);
    this.resistance = resistance; // in Ohms
    this.powerRating = 0.25; // 1/4W
    this.current = 0;
    this.voltageDrop = 0;
    
    this.pins = [
      { id: 'p1', name: 'Terminal 1', pinId: null },
      { id: 'p2', name: 'Terminal 2', pinId: null }
    ];
  }

  setResistance(val) {
    this.resistance = Math.max(1, Math.round(val));
    this.name = `Resistor ${this.formatResistance(this.resistance)}`;
  }

  formatResistance(ohms) {
    if (ohms >= 1000000) return `${(ohms / 1000000).toFixed(1).replace('.0', '')}MΩ`;
    if (ohms >= 1000) return `${(ohms / 1000).toFixed(1).replace('.0', '')}kΩ`;
    return `${ohms}Ω`;
  }

  draw(ctx, breadboard, isSelected) {
    const p1 = breadboard.getPin(this.pins[0].pinId);
    const p2 = breadboard.getPin(this.pins[1].pinId);
    if (!p1 || !p2) return;

    ctx.save();
    
    // Legs (bent wire)
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    // Body position (center between pins)
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const bodyLength = Math.min(26, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.75);
    const bodyRadius = 4.5;

    ctx.translate(midX, midY);
    ctx.rotate(angle);

    // Resistor Body (Beige ceramic color)
    ctx.fillStyle = '#e2d4b7';
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#78350f';
    ctx.lineWidth = isSelected ? 2.5 : 1;
    ctx.beginPath();
    ctx.roundRect(-bodyLength / 2, -bodyRadius, bodyLength, bodyRadius * 2, 2.5);
    ctx.fill();
    ctx.stroke();

    // Color bands
    const bands = getResistorColorBands(this.resistance);
    const bandWidth = 2.5;
    const bandOffsets = [-bodyLength * 0.3, -bodyLength * 0.1, bodyLength * 0.1, bodyLength * 0.32];

    bands.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(bandOffsets[i] - bandWidth / 2, -bodyRadius, bandWidth, bodyRadius * 2);
    });

    ctx.restore();

    // Draw pin contact points
    [p1, p2].forEach(p => {
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

// ----------------------------------------------------
// 3. LED (Light Emitting Diode)
// ----------------------------------------------------
export const LED_COLORS = {
  red: { name: 'Vermelho', hex: '#ef4444', glow: 'rgba(239, 68, 68, 0.8)', vf: 1.9, maxCurrent: 0.03 },
  green: { name: 'Verde', hex: '#22c55e', glow: 'rgba(34, 197, 94, 0.8)', vf: 2.1, maxCurrent: 0.03 },
  blue: { name: 'Azul', hex: '#3b82f6', glow: 'rgba(59, 130, 246, 0.8)', vf: 3.0, maxCurrent: 0.03 },
  yellow: { name: 'Amarelo', hex: '#eab308', glow: 'rgba(234, 179, 8, 0.8)', vf: 2.0, maxCurrent: 0.03 },
  white: { name: 'Branco', hex: '#f8fafc', glow: 'rgba(248, 250, 252, 0.9)', vf: 3.0, maxCurrent: 0.03 },
};

export class LedComponent extends Component {
  constructor(color = 'red') {
    super('led', `LED ${LED_COLORS[color]?.name || 'Vermelho'}`);
    this.color = color;
    this.isBurnt = false;
    this.current = 0; // in Amperes
    this.brightness = 0; // 0 to 1
    
    // Anode (long leg, +), Cathode (short leg, flat side, -)
    this.pins = [
      { id: 'anode', name: 'Ânodo (+)', pinId: null },
      { id: 'cathode', name: 'Cátodo (-)', pinId: null }
    ];
  }

  setColor(c) {
    if (LED_COLORS[c]) {
      this.color = c;
      this.name = `LED ${LED_COLORS[c].name}`;
    }
  }

  draw(ctx, breadboard, isSelected) {
    const p1 = breadboard.getPin(this.pins[0].pinId); // Anode
    const p2 = breadboard.getPin(this.pins[1].pinId); // Cathode
    if (!p1 || !p2) return;

    const conf = LED_COLORS[this.color] || LED_COLORS.red;

    ctx.save();
    
    // Legs
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    // LED Bulb Position
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const radius = 8;

    // Glowing effect when illuminated
    if (this.brightness > 0.05 && !this.isBurnt) {
      const glowGrad = ctx.createRadialGradient(midX, midY, radius * 0.5, midX, midY, radius * 3.5 * this.brightness);
      glowGrad.addColorStop(0, conf.glow);
      glowGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(midX, midY, radius * 3.5 * this.brightness, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bulb Base / Ring
    ctx.fillStyle = isSelected ? '#38bdf8' : '#334155';
    ctx.beginPath();
    ctx.arc(midX, midY, radius + 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Bulb Body
    if (this.isBurnt) {
      // Dark smoky burned LED
      ctx.fillStyle = '#27272a';
      ctx.beginPath();
      ctx.arc(midX, midY, radius, 0, Math.PI * 2);
      ctx.fill();

      // Smoke / Burn cross mark
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(midX - 5, midY - 5);
      ctx.lineTo(midX + 5, midY + 5);
      ctx.moveTo(midX + 5, midY - 5);
      ctx.lineTo(midX - 5, midY + 5);
      ctx.stroke();
    } else {
      // Active / Lit LED
      const intensity = Math.min(1, Math.max(0.2, this.brightness));
      ctx.fillStyle = conf.hex;
      ctx.globalAlpha = 0.65 + 0.35 * this.brightness;
      ctx.beginPath();
      ctx.arc(midX, midY, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1.0;

      // Gloss reflection highlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(midX - 2.5, midY - 2.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Anode (+) / Cathode (-) indicators
    ctx.fillStyle = '#22c55e'; // Anode green dot
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ef4444'; // Cathode red dot
    ctx.beginPath();
    ctx.arc(p2.x, p2.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ----------------------------------------------------
// 4. PUSH BUTTON (Tactile switch)
// ----------------------------------------------------
export class PushButtonComponent extends Component {
  constructor() {
    super('button', 'Botão Push-Button');
    this.isPressed = false;
    
    // Standard 4-leg breadboard pushbutton (legs 1-2 internally connected, 3-4 connected, switch connects 1-2 to 3-4)
    this.pins = [
      { id: 'p1', name: 'Pino 1A', pinId: null },
      { id: 'p2', name: 'Pino 1B', pinId: null },
      { id: 'p3', name: 'Pino 2A', pinId: null },
      { id: 'p4', name: 'Pino 2B', pinId: null }
    ];
  }

  press() {
    this.isPressed = true;
  }

  release() {
    this.isPressed = false;
  }

  toggle() {
    this.isPressed = !this.isPressed;
  }

  draw(ctx, breadboard, isSelected) {
    const p1 = breadboard.getPin(this.pins[0].pinId);
    const p2 = breadboard.getPin(this.pins[1].pinId);
    const p3 = breadboard.getPin(this.pins[2].pinId);
    const p4 = breadboard.getPin(this.pins[3].pinId);
    if (!p1 || !p3) return;

    const minX = Math.min(p1.x, p2 ? p2.x : p1.x, p3.x, p4 ? p4.x : p3.x) - 4;
    const maxX = Math.max(p1.x, p2 ? p2.x : p1.x, p3.x, p4 ? p4.x : p3.x) + 4;
    const minY = Math.min(p1.y, p2 ? p2.y : p1.y, p3.y, p4 ? p4.y : p3.y) - 4;
    const maxY = Math.max(p1.y, p2 ? p2.y : p1.y, p3.y, p4 ? p4.y : p3.y) + 4;

    const w = Math.max(24, maxX - minX);
    const h = Math.max(24, maxY - minY);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    ctx.save();

    // Outer plastic body
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#475569';
    ctx.lineWidth = isSelected ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 4);
    ctx.fill();
    ctx.stroke();

    // Round actuator in center
    ctx.fillStyle = this.isPressed ? '#0284c7' : '#38bdf8';
    ctx.shadowColor = this.isPressed ? '#38bdf8' : 'transparent';
    ctx.shadowBlur = this.isPressed ? 8 : 0;
    ctx.beginPath();
    ctx.arc(cx, cy, this.isPressed ? 6 : 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Pressed metallic ring
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();

    // Leg pins
    [p1, p2, p3, p4].filter(Boolean).forEach(p => {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

// ----------------------------------------------------
// 5. POTENTIOMETER (10k Trimpot / Rotary)
// ----------------------------------------------------
export class PotentiometerComponent extends Component {
  constructor(totalResistance = 10000) {
    super('potentiometer', `Potenciômetro ${totalResistance / 1000}kΩ`);
    this.totalResistance = totalResistance;
    this.ratio = 0.5; // 0.0 to 1.0 (wiper position)
    
    // 3 Pins: Terminal 1, Wiper (Center), Terminal 2
    this.pins = [
      { id: 't1', name: 'Terminal 1', pinId: null },
      { id: 'wiper', name: 'Cursor Central (Wiper)', pinId: null },
      { id: 't2', name: 'Terminal 2', pinId: null }
    ];
  }

  setRatio(val) {
    this.ratio = Math.max(0, Math.min(1, val));
  }

  getEffectiveResistance1() {
    return Math.max(1, this.totalResistance * this.ratio);
  }

  getEffectiveResistance2() {
    return Math.max(1, this.totalResistance * (1 - this.ratio));
  }

  draw(ctx, breadboard, isSelected) {
    const p1 = breadboard.getPin(this.pins[0].pinId);
    const pW = breadboard.getPin(this.pins[1].pinId);
    const p2 = breadboard.getPin(this.pins[2].pinId);
    if (!pW) return;

    const cx = pW.x;
    const cy = pW.y;
    const radius = 13;

    ctx.save();

    // Pot Body (Blue plastic casing)
    ctx.fillStyle = '#0284c7';
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#0369a1';
    ctx.lineWidth = isSelected ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - 15, cy - 15, 30, 30, 6);
    ctx.fill();
    ctx.stroke();

    // Knob Circle
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.stroke();

    // Indicator Arrow/Line
    const startAngle = -Math.PI * 0.75;
    const endAngle = Math.PI * 0.75;
    const currentAngle = startAngle + this.ratio * (endAngle - startAngle);

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(currentAngle) * (radius - 2), cy + Math.sin(currentAngle) * (radius - 2));
    ctx.stroke();

    ctx.restore();

    // Pins
    [p1, pW, p2].filter(Boolean).forEach((p, idx) => {
      ctx.fillStyle = idx === 1 ? '#f59e0b' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

// ----------------------------------------------------
// 6. LDR (Light Dependent Resistor / Photoresistor)
// ----------------------------------------------------
export class LdrComponent extends Component {
  constructor() {
    super('ldr', 'Sensor LDR (Fotoresistor)');
    this.lightLevel = 0.5; // 0.0 (total darkness) to 1.0 (bright light)
    
    this.pins = [
      { id: 'p1', name: 'Terminal 1', pinId: null },
      { id: 'p2', name: 'Terminal 2', pinId: null }
    ];
  }

  setLightLevel(val) {
    this.lightLevel = Math.max(0, Math.min(1, val));
  }

  // Dark ~ 1MΩ, Bright ~ 100Ω
  getResistance() {
    const minR = 100;
    const maxR = 1000000;
    // Exponential response to light
    return Math.round(maxR * Math.pow(minR / maxR, this.lightLevel));
  }

  draw(ctx, breadboard, isSelected) {
    const p1 = breadboard.getPin(this.pins[0].pinId);
    const p2 = breadboard.getPin(this.pins[1].pinId);
    if (!p1 || !p2) return;

    ctx.save();

    // Legs
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;

    // Ceramic disc head
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#78350f';
    ctx.lineWidth = isSelected ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(midX, midY, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Serpentine Cadmium Sulfide (CdS) trace
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(midX - 5, midY - 4);
    ctx.lineTo(midX + 5, midY - 4);
    ctx.lineTo(midX + 5, midY);
    ctx.lineTo(midX - 5, midY);
    ctx.lineTo(midX - 5, midY + 4);
    ctx.lineTo(midX + 5, midY + 4);
    ctx.stroke();

    ctx.restore();
  }
}

// ----------------------------------------------------
// 7. BUZZER (Active/Passive)
// ----------------------------------------------------
export class BuzzerComponent extends Component {
  constructor() {
    super('buzzer', 'Buzzer Sonoro');
    this.isActive = false;
    this.frequency = 2300;
    this.current = 0;
    
    // Positive (+) and Negative (-)
    this.pins = [
      { id: 'pos', name: 'Positivo (+)', pinId: null },
      { id: 'neg', name: 'Negativo (-)', pinId: null }
    ];
  }

  draw(ctx, breadboard, isSelected) {
    const p1 = breadboard.getPin(this.pins[0].pinId);
    const p2 = breadboard.getPin(this.pins[1].pinId);
    if (!p1 || !p2) return;

    ctx.save();

    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const radius = 12;

    // Sound waves animation when active
    if (this.isActive) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(midX, midY, radius + 5, -0.6, 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(midX, midY, radius + 10, -0.6, 0.6);
      ctx.stroke();
    }

    // Black cylindrical plastic case
    ctx.fillStyle = '#09090b';
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#27272a';
    ctx.lineWidth = isSelected ? 2.5 : 2;
    ctx.beginPath();
    ctx.arc(midX, midY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Central sound hole
    ctx.fillStyle = '#27272a';
    ctx.beginPath();
    ctx.arc(midX, midY, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // (+) Marker label
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 9px sans-serif';
    ctx.fillText('+', p1.x - 3, p1.y - 5);

    ctx.restore();
  }
}

// ----------------------------------------------------
// 8. TRANSISTOR NPN (PN2222 / BC548)
// ----------------------------------------------------
export class TransistorNpnComponent extends Component {
  constructor() {
    super('transistor_npn', 'Transistor NPN (PN2222)');
    this.hfe = 150; // Current gain (beta)
    this.vbe = 0.7; // Base-emitter drop
    this.isConducting = false;
    
    // Collector, Base, Emitter
    this.pins = [
      { id: 'c', name: 'Coletor (C)', pinId: null },
      { id: 'b', name: 'Base (B)', pinId: null },
      { id: 'e', name: 'Emissor (E)', pinId: null }
    ];
  }

  draw(ctx, breadboard, isSelected) {
    const pC = breadboard.getPin(this.pins[0].pinId);
    const pB = breadboard.getPin(this.pins[1].pinId);
    const pE = breadboard.getPin(this.pins[2].pinId);
    if (!pB) return;

    const cx = pB.x;
    const cy = pB.y;

    ctx.save();

    // TO-92 semi-circular plastic case
    ctx.fillStyle = '#18181b';
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#3f3f46';
    ctx.lineWidth = isSelected ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 9, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Labels
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '7px sans-serif';
    if (pC) ctx.fillText('C', pC.x - 2, pC.y - 4);
    if (pB) ctx.fillText('B', pB.x - 2, pB.y - 4);
    if (pE) ctx.fillText('E', pE.x - 2, pE.y - 4);

    ctx.restore();
  }
}

// ----------------------------------------------------
// 9. JUMPER WIRE
// ----------------------------------------------------
export const WIRE_COLORS = [
  { name: 'Vermelho (+5V)', hex: '#ef4444' },
  { name: 'Preto (GND)', hex: '#18181b' },
  { name: 'Azul', hex: '#3b82f6' },
  { name: 'Verde', hex: '#22c55e' },
  { name: 'Amarelo', hex: '#eab308' },
  { name: 'Branco', hex: '#f8fafc' },
  { name: 'Laranja', hex: '#f97316' },
];

export class WireComponent extends Component {
  constructor(color = '#ef4444') {
    super('wire', 'Fio Jumper');
    this.color = color;
    
    this.pins = [
      { id: 'start', name: 'Ponta 1', pinId: null },
      { id: 'end', name: 'Ponta 2', pinId: null }
    ];
  }

  draw(ctx, breadboard, isSelected) {
    const p1 = breadboard.getPin(this.pins[0].pinId);
    const p2 = breadboard.getPin(this.pins[1].pinId);
    if (!p1 || !p2) return;

    ctx.save();

    // Draw flexible curved wire (Bézier curve)
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const curveOffset = Math.min(35, dist * 0.25);

    // Wire shadow
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(p1.x + 2, p1.y + 4);
    ctx.quadraticCurveTo(midX + 2, midY - curveOffset + 4, p2.x + 2, p2.y + 4);
    ctx.stroke();

    // Outer wire jacket
    ctx.strokeStyle = isSelected ? '#38bdf8' : this.color;
    ctx.lineWidth = isSelected ? 4.5 : 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.quadraticCurveTo(midX, midY - curveOffset, p2.x, p2.y);
    ctx.stroke();

    // Pin header connectors (male pin boots)
    [p1, p2].forEach(p => {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }
}
