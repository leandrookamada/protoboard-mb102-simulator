/**
 * Ready-made circuits for each work area.
 * The assembly steps are generated from the components (see guide.js).
 */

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
  createComponent
} from './components.js';

const RED = '#ef4444';
const BLACK = '#18181b';

function at(component, ...pinIds) {
  pinIds.forEach((id, i) => component.setPinConnection(i, id));
  return component;
}

export const SAMPLE_CIRCUITS = [
  {
    id: 'led_resistor',
    title: '1. LED com Resistor de Proteção',
    difficulty: 'Fácil',
    description: 'Circuito fundamental de eletrônica: alimenta um LED de 5mm utilizando um resistor de 220Ω para limitar a corrente e evitar a queima do componente.',
    tip: 'O LED acende com cerca de 14 mA, dentro do limite seguro.',
    load: () => [
      new PowerModuleComponent(),
      at(new WireComponent(RED), 'TP_PLUS_10', 'a10'),
      at(new ResistorComponent(220), 'd10', 'd15'),
      at(new LedComponent('red'), 'e15', 'e16'),
      at(new WireComponent(BLACK), 'a16', 'TP_MINUS_16')
    ]
  },
  {
    id: 'button_led',
    title: '2. Botão Push-Button Acionando LED',
    difficulty: 'Fácil',
    description: 'Aprenda a chavear circuitos. Enquanto o botão táctil estiver pressionado, o circuito fecha e acende o LED verde.',
    tip: 'Mantenha o botão pressionado na tela para acender o LED.',
    load: () => [
      new PowerModuleComponent(),
      at(new WireComponent(RED), 'TP_PLUS_10', 'a10'),
      at(new PushButtonComponent(), 'e10', 'f10', 'e12', 'f12'),
      at(new ResistorComponent(330), 'c12', 'c17'),
      at(new LedComponent('green'), 'e17', 'e18'),
      at(new WireComponent(BLACK), 'a18', 'TP_MINUS_18')
    ]
  },
  {
    id: 'potentiometer_dimmer',
    title: '3. Controle de Brilho com Potenciômetro (Dimmer)',
    difficulty: 'Médio',
    description: 'Utiliza um potenciômetro rotativo de 10kΩ como reostato em série para variar a corrente e controlar suavemente a luminosidade do LED azul.',
    tip: 'Selecione o potenciômetro na tela e gire para ver o brilho aumentar ou diminuir.',
    load: () => {
      const pot = at(new PotentiometerComponent(10000), 'e10', 'e11', 'e12');
      pot.setRatio(0.9);
      return [
        new PowerModuleComponent(),
        at(new WireComponent(RED), 'TP_PLUS_12', 'a12'),
        pot,
        at(new ResistorComponent(220), 'c11', 'c16'),
        at(new LedComponent('blue'), 'e16', 'e17'),
        at(new WireComponent(BLACK), 'a17', 'TP_MINUS_17')
      ];
    }
  },
  {
    id: 'buzzer_alarm',
    title: '4. Alarme Sonoro com Buzzer Ativo',
    difficulty: 'Fácil',
    description: 'Circuito de buzina/alarme que emite tom sonoro real enquanto o botão é pressionado, simulando o buzzer ativo do kit.',
    tip: 'Mantenha o botão pressionado e ouça o som do buzzer.',
    load: () => [
      new PowerModuleComponent(),
      at(new WireComponent(RED), 'TP_PLUS_10', 'a10'),
      at(new PushButtonComponent(), 'e10', 'f10', 'e12', 'f12'),
      at(new BuzzerComponent(), 'c12', 'c15'),
      at(new WireComponent(BLACK), 'a15', 'TP_MINUS_15')
    ]
  },
  {
    id: 'ldr_transistor',
    title: '5. Sensor de Luz Automático (LDR + Transistor NPN)',
    difficulty: 'Difícil',
    description: 'Interruptor crepuscular: com luz, o LDR tem resistência baixa e segura a base do transistor perto de 0 V. Quando escurece, a resistência sobe, o transistor conduz e acende o LED amarelo.',
    tip: 'Selecione o LDR na tela e diminua a luz ambiente: o LED acende quando escurece.',
    load: () => {
      const ldr = at(new LdrComponent(), 'c15', 'c18');
      ldr.setLightLevel(0.8);
      return [
        new PowerModuleComponent(),
        at(new ResistorComponent(220), 'TP_PLUS_13', 'a13'),
        at(new LedComponent('yellow'), 'd13', 'd14'),
        at(new TransistorNpnComponent(), 'e14', 'e15', 'e16'),
        at(new ResistorComponent(10000), 'TP_PLUS_15', 'a15'),
        ldr,
        at(new WireComponent(BLACK), 'a18', 'TP_MINUS_18'),
        at(new WireComponent(BLACK), 'a16', 'TP_MINUS_16')
      ];
    }
  }
];

/** Shorthand for the free surfaces: put('resistor', { val: 100 }, [0, 0], [4, 0]) */
function put(type, props, ...points) {
  return at(createComponent(type, props), ...points.map(([x, y]) => `p:${x}:${y}`));
}

function wire(from, to, bend = 'h', color = RED) {
  const w = put('wire', { color }, from, to);
  w.bend = bend;
  return w;
}

const closed = (sw) => {
  sw.isPressed = true;
  return sw;
};

export const BENCH_CIRCUITS = [
  {
    id: 'bench_led',
    title: '1. LED direto na bateria, com resistor',
    difficulty: 'Fácil',
    description: 'O mesmo LED com resistor, mas sem protoboard: as pernas das peças são unidas direto umas nas outras.',
    tip: 'Arraste uma peça para longe e veja o circuito abrir; aproxime de novo e ela gruda.',
    load: () => [
      put('battery', { voltage: 9, internal: 1.5 }, [0, 8], [8, 8]),
      put('resistor', { val: 470 }, [0, 0], [6, 0]),
      put('led', { color: 'red' }, [6, 0], [10, 0]),
      wire([0, 8], [0, 0]),
      wire([10, 0], [8, 8], 'h', BLACK)
    ]
  },
  {
    id: 'bench_lamp',
    title: '2. Lâmpada com chave',
    difficulty: 'Fácil',
    description: 'Uma bateria, uma chave e uma lâmpada formam o circuito mais simples de todos.',
    tip: 'Clique na chave para abrir e fechar o circuito.',
    load: () => [
      put('battery', { voltage: 9, internal: 1.5 }, [0, 7], [8, 7]),
      put('switch', {}, [0, 0], [4, 0]),
      put('lamp', {}, [4, 0], [8, 0]),
      wire([0, 7], [0, 0]),
      wire([8, 0], [8, 7], 'h', BLACK)
    ]
  },
  {
    id: 'bench_parallel',
    title: '3. LEDs em paralelo e pilhas em série',
    difficulty: 'Médio',
    description: 'Duas pilhas de 1,5V em série somam 3V. Dois ramos em paralelo, cada um com seu resistor, acendem de forma independente.',
    tip: 'Meça com o multímetro a tensão em cada pilha e no conjunto.',
    load: () => [
      put('battery', { voltage: 1.5, internal: 0.3 }, [0, 10], [8, 10]),
      put('battery', { voltage: 1.5, internal: 0.3 }, [8, 10], [16, 10]),
      put('resistor', { val: 47 }, [2, 0], [8, 0]),
      put('led', { color: 'red' }, [8, 0], [12, 0]),
      put('resistor', { val: 47 }, [2, 4], [8, 4]),
      put('led', { color: 'yellow' }, [8, 4], [12, 4]),
      wire([0, 10], [2, 4]),
      wire([2, 4], [2, 0]),
      wire([12, 0], [12, 4], 'h', BLACK),
      wire([12, 4], [16, 10], 'h', BLACK)
    ]
  }
];

export const SCHEMATIC_CIRCUITS = [
  {
    id: 'schematic_ohm',
    title: '1. Lei de Ohm com amperímetro e voltímetro',
    difficulty: 'Fácil',
    description: 'U = R · I. O amperímetro fica em série, para a corrente passar por ele. O voltímetro fica em paralelo com o resistor.',
    load: () => [
      put('battery', { voltage: 9 }, [0, 2], [0, 6]),
      put('ammeter', {}, [2, 0], [6, 0]),
      put('resistor', { val: 100 }, [10, 2], [10, 6]),
      put('voltmeter', {}, [15, 2], [15, 6]),
      wire([0, 2], [2, 0], 'v'),
      wire([6, 0], [10, 2]),
      wire([10, 2], [15, 2]),
      wire([10, 6], [15, 6]),
      wire([10, 6], [0, 6], 'v')
    ]
  },
  {
    id: 'schematic_series',
    title: '2. Resistores em série',
    difficulty: 'Fácil',
    description: 'Em série a corrente é a mesma em todos os resistores e a tensão se divide. A resistência equivalente é a soma.',
    load: () => [
      put('battery', { voltage: 12 }, [0, 2], [0, 6]),
      put('ammeter', {}, [2, 0], [6, 0]),
      put('resistor', { val: 100 }, [8, 0], [12, 0]),
      put('resistor', { val: 200 }, [14, 2], [14, 6]),
      put('resistor', { val: 300 }, [10, 8], [6, 8]),
      wire([0, 2], [2, 0], 'v'),
      wire([6, 0], [8, 0]),
      wire([12, 0], [14, 2]),
      wire([14, 6], [10, 8], 'v'),
      wire([6, 8], [0, 6])
    ]
  },
  {
    id: 'schematic_parallel',
    title: '3. Resistores em paralelo',
    difficulty: 'Médio',
    description: 'Em paralelo a tensão é a mesma e a corrente se divide: o amperímetro A1 mede a soma de A2 e A3.',
    load: () => [
      put('battery', { voltage: 12 }, [0, 4], [0, 8]),
      put('ammeter', {}, [2, 0], [6, 0]),
      put('ammeter', {}, [9, 2], [9, 6]),
      put('ammeter', {}, [15, 2], [15, 6]),
      put('resistor', { val: 100 }, [9, 7], [9, 11]),
      put('resistor', { val: 200 }, [15, 7], [15, 11]),
      wire([0, 4], [2, 0], 'v'),
      wire([6, 0], [9, 0]),
      wire([9, 0], [9, 2]),
      wire([9, 0], [15, 2]),
      wire([9, 6], [9, 7]),
      wire([15, 6], [15, 7]),
      wire([15, 11], [9, 13], 'v'),
      wire([9, 11], [9, 13]),
      wire([9, 13], [0, 8])
    ]
  },
  {
    id: 'schematic_lamps',
    title: '4. Lâmpadas em paralelo com chaves',
    difficulty: 'Fácil',
    description: 'É assim que se liga a iluminação de uma casa: cada lâmpada tem sua chave e recebe a tensão inteira da fonte.',
    load: () => [
      put('battery', { voltage: 9 }, [0, 4], [0, 8]),
      closed(put('switch', {}, [6, 1], [6, 5])),
      put('lamp', {}, [6, 6], [6, 10]),
      put('switch', {}, [12, 1], [12, 5]),
      put('lamp', {}, [12, 6], [12, 10]),
      wire([0, 4], [6, 0], 'v'),
      wire([6, 0], [6, 1]),
      wire([6, 0], [12, 1]),
      wire([6, 5], [6, 6]),
      wire([12, 5], [12, 6]),
      wire([12, 10], [6, 11], 'v'),
      wire([6, 10], [6, 11]),
      wire([6, 11], [0, 8])
    ]
  },
  {
    id: 'schematic_night_light',
    title: '5. Sensor crepuscular (LDR + transistor)',
    difficulty: 'Difícil',
    description: 'O exemplo 5 da protoboard em forma de esquema, com símbolos de terra: todos os pontos com esse símbolo são ligados entre si.',
    load: () => {
      const ldr = put('ldr', {}, [8, 8], [8, 12]);
      ldr.setLightLevel(0.8);
      return [
        put('battery', { voltage: 5 }, [0, 4], [0, 8]),
        put('resistor', { val: 10000 }, [8, 1], [8, 5]),
        ldr,
        put('resistor', { val: 220 }, [15, -5], [15, -1]),
        put('led', { color: 'yellow' }, [15, 0], [15, 4]),
        put('transistor_npn', {}, [15, 5], [13, 7], [15, 9]),
        put('ground', {}, [0, 10]),
        put('ground', {}, [8, 13]),
        put('ground', {}, [15, 11]),
        wire([0, 4], [8, -6], 'v'),
        wire([8, -6], [15, -5]),
        wire([8, -6], [8, 1]),
        wire([15, -1], [15, 0]),
        wire([15, 4], [15, 5]),
        wire([8, 5], [8, 8]),
        wire([8, 7], [13, 7]),
        wire([8, 12], [8, 13]),
        wire([15, 9], [15, 11]),
        wire([0, 8], [0, 10])
      ];
    }
  }
];
