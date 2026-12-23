/**
 * Controles na tela: botões de virar, faixa de deslizar e barras de acelerador e freio. Cada dedo é acompanhado pelo próprio `pointerId`,
 * e qualquer fim de toque (soltar, cancelar, perder a captura) devolve o comando a zero.
 */
export class TouchControls {
  constructor(root, input) {
    this.root = root;
    this.input = input;
  }

  attach(listen) {
    for (const element of this.root.querySelectorAll('[data-hold]')) {
      this.#hold(listen, element, {
        move: () => { this.input.touch[element.dataset.hold] = true; element.classList.add('on'); },
        end: () => { this.input.touch[element.dataset.hold] = false; element.classList.remove('on'); },
      });
    }
    // Barra de direção, como os pedais: o lugar do dedo é o comando. O meio é reto; as pontas, volante todo.
    for (const element of this.root.querySelectorAll('[data-wheel]')) {
      const set = (value) => {
        this.input.touch.wheel = value;
        element.style.setProperty('--turn', (value ?? 0).toFixed(3));
        element.setAttribute('aria-valuenow', Math.round(-(value ?? 0) * 100));
        element.classList.toggle('on', value !== null);
      };
      this.#hold(listen, element, {
        move: (e) => {
          const box = element.getBoundingClientRect();
          // 8% de folga em cada ponta, como nos pedais.
          set(Math.min(1, Math.max(-1, (box.left + box.width / 2 - e.clientX) / (box.width * 0.42))));
        },
        end: () => set(null),
      });
    }
    for (const element of this.root.querySelectorAll('[data-pedal]')) {
      const id = element.dataset.pedal;
      const set = (value) => {
        this.input.touch[id] = value;
        element.style.setProperty('--level', value.toFixed(3));
        element.setAttribute('aria-valuenow', Math.round(value * 100));
      };
      this.#hold(listen, element, {
        move: (e) => {
          const box = element.getBoundingClientRect();
          // 8% de folga embaixo e em cima: zero e cem por cento ficam fáceis de alcançar.
          const y = (box.bottom - e.clientY) / box.height;
          set(Math.min(1, Math.max(0, (y - 0.08) / 0.84)));
        },
        end: () => set(0),
      });
    }
  }

  #hold(listen, element, { move, end }) {
    let pointer = null;
    const finish = (e) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      end();
    };
    listen(element, 'pointerdown', (e) => {
      if (pointer !== null || e.button > 0) return;
      e.preventDefault();
      pointer = e.pointerId;
      element.setPointerCapture(pointer);
      this.input.used = true;
      move(e);
    });
    listen(element, 'pointermove', (e) => e.pointerId === pointer && move(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(element, type, finish);
    listen(element, 'contextmenu', (e) => e.preventDefault());
    // Troca de aba ou perda de foco: o navegador pode nunca avisar que o dedo saiu.
    const drop = () => { pointer = null; end(); };
    listen(window, 'blur', drop);
    listen(document, 'visibilitychange', drop);
  }
}
