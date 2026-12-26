/**
 * Pre-built Guided Circuits based on the AliExpress MB-102 Starter Kit.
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
  WireComponent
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
