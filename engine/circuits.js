/**
 * Pre-built Guided Circuits based on the AliExpress MB-102 Starter Kit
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

export const SAMPLE_CIRCUITS = [
  {
    id: 'led_resistor',
    title: '1. LED com Resistor de Proteção',
    category: 'Iniciante',
    difficulty: 'Fácil',
    description: 'Circuito fundamental de eletrônica: alimenta um LED de 5mm utilizando um resistor de 220Ω para limitar a corrente e evitar a queima do componente.',
    steps: [
      '1. Conecte o Módulo de Fonte MB-102 na coluna 1 da protoboard.',
      '2. Conecte um fio Jumper vermelho do Barramento Positivo (+) superior até o furo E10.',
      '3. Insira o Resistor de 220Ω entre os furos D10 e D15.',
      '4. Insira o LED Vermelho: perna longa (Ânodo +) no furo E15 e perna curta (Cátodo -) no furo E16.',
      '5. Conecte um fio Jumper preto do furo D16 até o Barramento Negativo (-) superior.',
      '6. Ligue a chave do Módulo de Fonte e veja o LED acender com brilho seguro!'
    ],
    load: () => {
      const pwr = new PowerModuleComponent();
      
      const wire1 = new WireComponent('#ef4444');
      wire1.pins[0].pinId = 'TP_PLUS_10';
      wire1.pins[1].pinId = 'e10';

      const res = new ResistorComponent(220);
      res.pins[0].pinId = 'd10';
      res.pins[1].pinId = 'd15';

      const led = new LedComponent('red');
      led.pins[0].pinId = 'e15'; // Anode
      led.pins[1].pinId = 'e16'; // Cathode

      const wire2 = new WireComponent('#18181b');
      wire2.pins[0].pinId = 'd16';
      wire2.pins[1].pinId = 'TP_MINUS_16';

      return [pwr, wire1, res, led, wire2];
    }
  },
  {
    id: 'button_led',
    title: '2. Botão Push-Button Acionando LED',
    category: 'Iniciante',
    difficulty: 'Fácil',
    description: 'Aprenda a chavear circuitos. Ao clicar ou manter pressionado o botão táctil, o circuito fecha e acende o LED verde.',
    steps: [
      '1. Conecte o Módulo de Fonte MB-102.',
      '2. Conecte o fio Jumper vermelho do Barramento (+) até o furo E10.',
      '3. Insira o Botão táctil entre as colunas 10 e 12 (furos D10, D12, C10, C12).',
      '4. Conecte o Resistor de 330Ω entre os furos E12 e E17.',
      '5. Insira o LED Verde com o Ânodo no furo D17 e Cátodo no furo D18.',
      '6. Conecte o fio Jumper preto do furo C18 até o Barramento (-).',
      '7. Clique no botão azul na tela para acender o LED!'
    ],
    load: () => {
      const pwr = new PowerModuleComponent();

      const wire1 = new WireComponent('#ef4444');
      wire1.pins[0].pinId = 'TP_PLUS_10';
      wire1.pins[1].pinId = 'e10';

      const btn = new PushButtonComponent();
      btn.pins[0].pinId = 'd10';
      btn.pins[1].pinId = 'c10';
      btn.pins[2].pinId = 'd12';
      btn.pins[3].pinId = 'c12';

      const res = new ResistorComponent(330);
      res.pins[0].pinId = 'e12';
      res.pins[1].pinId = 'e17';

      const led = new LedComponent('green');
      led.pins[0].pinId = 'd17';
      led.pins[1].pinId = 'd18';

      const wire2 = new WireComponent('#18181b');
      wire2.pins[0].pinId = 'c18';
      wire2.pins[1].pinId = 'TP_MINUS_18';

      return [pwr, wire1, btn, res, led, wire2];
    }
  },
  {
    id: 'potentiometer_dimmer',
    title: '3. Controle de Brilho com Potenciômetro (Dimmer)',
    category: 'Intermediário',
    difficulty: 'Médio',
    description: 'Utiliza um potenciômetro rotativo de 10kΩ como reostato em série para variar a corrente e controlar suavemente a luminosidade do LED azul.',
    steps: [
      '1. Conecte o Módulo de Fonte MB-102.',
      '2. Conecte o Jumper vermelho do Barramento (+) até o terminal esquerdo do potenciômetro no furo E10.',
      '3. Insira o Potenciômetro nos furos D10 (T1), D11 (Wiper) e D12 (T2).',
      '4. Conecte o Resistor de 220Ω de segurança entre o cursor central (furo E11) e o furo E16.',
      '5. Insira o LED Azul com Ânodo no furo D16 e Cátodo no furo D17.',
      '6. Conecte o Jumper preto do furo E17 até o Barramento (-).',
      '7. Gire o potenciômetro na tela para ver o brilho aumentar ou diminuir.'
    ],
    load: () => {
      const pwr = new PowerModuleComponent();

      const wire1 = new WireComponent('#ef4444');
      wire1.pins[0].pinId = 'TP_PLUS_10';
      wire1.pins[1].pinId = 'e10';

      const pot = new PotentiometerComponent(10000);
      pot.pins[0].pinId = 'd10';
      pot.pins[1].pinId = 'd11';
      pot.pins[2].pinId = 'd12';
      pot.ratio = 0.7;

      const res = new ResistorComponent(220);
      res.pins[0].pinId = 'e11';
      res.pins[1].pinId = 'e16';

      const led = new LedComponent('blue');
      led.pins[0].pinId = 'd16';
      led.pins[1].pinId = 'd17';

      const wire2 = new WireComponent('#18181b');
      wire2.pins[0].pinId = 'e17';
      wire2.pins[1].pinId = 'TP_MINUS_17';

      return [pwr, wire1, pot, res, led, wire2];
    }
  },
  {
    id: 'buzzer_alarm',
    title: '4. Alarme Sonoro com Buzzer Ativo',
    category: 'Iniciante',
    difficulty: 'Fácil',
    description: 'Circuito de buzina/alarme que emite tom sonoro real quando o botão é pressionado, simulando o buzzer piezoelétrico do kit.',
    steps: [
      '1. Conecte o Módulo de Fonte MB-102.',
      '2. Conecte o Jumper vermelho do Barramento (+) até o furo E10.',
      '3. Insira o Botão táctil entre as colunas 10 e 12.',
      '4. Conecte o Buzzer: pino Positivo (+) no furo E12 e pino Negativo (-) no furo E14.',
      '5. Conecte o Jumper preto do furo D14 até o Barramento (-).',
      '6. Pressione o botão e ouça o som característico do buzzer!'
    ],
    load: () => {
      const pwr = new PowerModuleComponent();

      const wire1 = new WireComponent('#ef4444');
      wire1.pins[0].pinId = 'TP_PLUS_10';
      wire1.pins[1].pinId = 'e10';

      const btn = new PushButtonComponent();
      btn.pins[0].pinId = 'd10';
      btn.pins[1].pinId = 'c10';
      btn.pins[2].pinId = 'd12';
      btn.pins[3].pinId = 'c12';

      const buzz = new BuzzerComponent();
      buzz.pins[0].pinId = 'e12';
      buzz.pins[1].pinId = 'e14';

      const wire2 = new WireComponent('#18181b');
      wire2.pins[0].pinId = 'd14';
      wire2.pins[1].pinId = 'TP_MINUS_14';

      return [pwr, wire1, btn, buzz, wire2];
    }
  },
  {
    id: 'ldr_transistor',
    title: '5. Sensor de Luz Automático (LDR + Transistor NPN)',
    category: 'Avançado',
    difficulty: 'Médio',
    description: 'Interruptor crepuscular automático: Quando a luz ambiente diminui (ajustando o slider do LDR), o transistor NPN conduz e acende o LED amarelo.',
    steps: [
      '1. Conecte o Módulo de Fonte MB-102.',
      '2. Conecte o sensor LDR entre o Barramento (+) e o furo E15 (Base do circuito).',
      '3. Insira o Transistor NPN (PN2222): Coletor no furo E14, Base no furo E15, Emissor no furo E16.',
      '4. Conecte o Resistor de 10kΩ de pull-down entre a Base (furo D15) e o Barramento (-).',
      '5. Conecte o Resistor limitador de 220Ω do Barramento (+) até o Anodo do LED Amarelo no furo D13.',
      '6. Conecte o Catodo do LED no furo D14 (Coletor do Transistor).',
      '7. Conecte o Emissor (furo D16) ao Barramento (-).',
      '8. Ajuste o controle de luz do LDR para ver a mágica acontecer!'
    ],
    load: () => {
      const pwr = new PowerModuleComponent();

      // LDR from + to Base (col 15)
      const wirePwrLdr = new WireComponent('#ef4444');
      wirePwrLdr.pins[0].pinId = 'TP_PLUS_15';
      wirePwrLdr.pins[1].pinId = 'e15';

      const ldr = new LdrComponent();
      ldr.pins[0].pinId = 'd15';
      ldr.pins[1].pinId = 'c15';
      ldr.lightLevel = 0.8;

      // Resistor from VCC to LED Anode
      const resLed = new ResistorComponent(220);
      resLed.pins[0].pinId = 'TP_PLUS_13';
      resLed.pins[1].pinId = 'e13';

      // LED
      const led = new LedComponent('yellow');
      led.pins[0].pinId = 'd13';
      led.pins[1].pinId = 'd14'; // To Collector

      // Transistor
      const trans = new TransistorNpnComponent();
      trans.pins[0].pinId = 'e14'; // C
      trans.pins[1].pinId = 'b15'; // B
      trans.pins[2].pinId = 'e16'; // E

      // Base pulldown resistor
      const resBase = new ResistorComponent(10000);
      resBase.pins[0].pinId = 'a15';
      resBase.pins[1].pinId = 'TP_MINUS_15';

      // Emitter to GND
      const wireGnd = new WireComponent('#18181b');
      wireGnd.pins[0].pinId = 'd16';
      wireGnd.pins[1].pinId = 'TP_MINUS_16';

      return [pwr, wirePwrLdr, ldr, resLed, led, trans, resBase, wireGnd];
    }
  }
];
