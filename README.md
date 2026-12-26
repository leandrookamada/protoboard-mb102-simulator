# ⚡ Simulador Interativo de Protoboard MB-102 (Starter Kit)

Laboratório virtual interativo em HTML5 Canvas, Web Audio API e JavaScript moderno para prototipar, simular e testar circuitos eletrônicos antes de montá-los na protoboard física MB-102 (830 furos).

![Protoboard MB-102](preview.png)

## 🧭 Três áreas de trabalho

| Área | Para quê |
| --- | --- |
| 🟦 **Protoboard** | Montar nos furos da MB-102, com guia físico passo a passo |
| 🔧 **Bancada** | Ligar as peças **direto umas nas outras**, sem protoboard: encoste as pernas e elas se unem |
| 📐 **Esquema** | Desenhar o circuito como na escola, com linhas e símbolos (fonte, resistor, lâmpada, amperímetro, voltímetro, chave, LED, terra...), com tabela de U, I e P |

Cada área guarda o próprio circuito enquanto a página está aberta. As três usam o mesmo motor de simulação.

![Bancada livre](preview-bancada.png)
![Esquema elétrico](preview-esquema.png)

---

## 🎯 Objetivo

Eliminar o risco de queimar componentes e facilitar o aprendizado de eletrônica para quem comprou o kit iniciante no AliExpress. Você pode montar o circuito na tela, ver os LEDs acenderem com brilho realista, girar potenciômetros, ouvir o buzzer piezoelétrico, medir nós com multímetro digital e conferir o guia de furos passo a passo, gerado a partir do circuito que está na tela, para espetar as pernas dos componentes na protoboard real sem erro.

---

## 🛠️ Componentes Suportados do Kit

- **Protoboard MB-102 (830 Pontos):** 4 barramentos de alimentação com 50 furos cada (+ / -) e linhas A-J nas colunas 1 a 63.
- **Módulo de Fonte MB-102:** Chave liga/desliga comutável entre 5.0V e 3.3V.
- **Resistores (1/4W):** 220Ω, 330Ω, 1kΩ, 10kΩ ou qualquer valor customizado, com aviso de superaquecimento e cálculo automático das faixas de cores (4 bandas).
- **LEDs (5mm):** Vermelho, Verde, Azul, Amarelo e Branco com queda de tensão direta $V_f$ e proteção contra sobrecorrente (queima se ligado sem resistor, e pode ser trocado no Inspetor).
- **Botões Push-Button (Tácteis):** Conduz enquanto você mantém pressionado, ou pode ser travado pelo Inspetor.
- **Potenciômetro Rotativo (10kΩ):** Ajuste de razão (0 a 100%) em tempo real.
- **Sensor de Luz LDR (Fotoresistor):** Variação de resistência proporcional ao slider de iluminação ambiente.
- **Buzzer Sonoro Ativo:** Emissão de áudio real no navegador via Web Audio API.
- **Transistor NPN (PN2222/BC548):** Condução e amplificação para circuitos automáticos (ex: sensor crepuscular).
- **Fios Jumper Coloridos:** Snapping magnético aos furos com paleta de cores padrão (Vermelho, Preto, Azul, Verde, Amarelo, Laranja, Branco).
- **Baterias, Lâmpada, Chave, Amperímetro e Voltímetro:** Disponíveis na Bancada e no Esquema, com valores ajustáveis no Inspetor.
- **Multímetro Digital DC:** Pontas de prova vermelha (+) e preta (COM) com medição de voltagem instantânea nos nós.

---

## 🕹️ Controles

| Ação | Como fazer |
| --- | --- |
| Inserir componente | Clique nele à esquerda e depois em um furo ou ponto. Sobre uma perna existente (Bancada e Esquema), ele já entra ligado |
| Mover | Arraste o corpo da peça. Na Protoboard e na Bancada, dá para arrastar só uma perna (fios, resistores, LEDs e LDR) |
| Puxar um fio no Esquema | Arraste a partir de um terminal até outro terminal ou até o meio de um fio |
| Abrir/fechar uma chave | Clique nela |
| Ver a corrente circulando | Botão `⚡ Corrente` (sentido convencional, do + para o −) |
| Girar (Bancada e Esquema) ou inverter as pontas (Protoboard) | Tecla `R` |
| Excluir | `Delete` ou `Backspace` |
| Mover a vista / zoom | Arraste uma área vazia / roda do mouse |
| Multímetro | Clique: ponta vermelha. Botão direito: ponta preta |
| Cancelar ferramenta | `Esc` |

---

## 🔬 Como a Simulação Funciona

O motor (`engine/solver.js`) resolve o circuito em corrente contínua por análise nodal com Newton-Raphson, usando modelo exponencial para os LEDs e Ebers-Moll para o transistor. As tensões e correntes valem para qualquer ligação em série ou paralelo, não só para os exemplos.

No Esquema, um fio que termina no meio de outro se liga a ele (ponto preto). Fios que só se cruzam não se ligam. A fonte é ideal; na Bancada, as baterias têm resistência interna.

Limitações:

- As bolinhas da corrente são ilustrativas: a velocidade cresce com a corrente, mas não em proporção exata.
- Só corrente contínua em regime permanente: não há capacitores nem efeitos no tempo.
- Os modelos usam valores típicos. O LED queima acima de 60 mA (2x o máximo contínuo) e o módulo de fonte acusa sobrecarga acima de 700 mA.
- Os barramentos são contínuos de ponta a ponta. Em algumas MB-102 reais eles são **divididos no meio**: confira a sua com um multímetro.

---

## 📂 Projetos Prontos

**Protoboard**

1. **LED Básico com Resistor de Proteção** (Iniciante)
2. **Botão Push-Button Chaveando LED** (Iniciante)
3. **Controle de Brilho com Potenciômetro - Dimmer** (Intermediário)
4. **Alarme Sonoro com Buzzer Ativo e Botão** (Iniciante)
5. **Sensor de Luz Automático (LDR + Transistor NPN)** (Avançado)

**Bancada:** LED direto na bateria com resistor, lâmpada com chave, LEDs em paralelo com pilhas em série.

**Esquema:** Lei de Ohm, resistores em série, resistores em paralelo, lâmpadas em paralelo com chaves, sensor crepuscular.

---

## 🚀 Como Executar

Por ser uma aplicação web pura (Vanilla JS, HTML5 e CSS3 moderno), não necessita de nenhuma instalação pesada:

1. Clone o repositório:
```bash
git clone https://github.com/leandrookamada/protoboard-mb102-simulator.git
cd protoboard-mb102-simulator
```

2. Rode um servidor local (abrir o `index.html` direto do disco não funciona, porque o navegador bloqueia módulos JavaScript em `file://`):
```bash
python3 -m http.server 8080
# Acesse http://localhost:8080
```

### Testes

Requer Node.js 20 ou superior, sem dependências para instalar:
```bash
npm test
```

---

## 📄 Licença

Este projeto é disponibilizado sob a licença [MIT](LICENSE).
