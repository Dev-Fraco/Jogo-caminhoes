const LABELS = {
  physics: 'Ligando o motor de física',
  graphics: 'Preparando os gráficos',
  track: 'Baixando e montando Interlagos',
  provingGround: 'Montando o campo de provas',
  camera: 'Posicionando as câmeras',
  hud: 'Abrindo o painel',
};

/** Tela de carregamento e de erro. Funciona mesmo que o restante do jogo falhe. */
export class BootScreen {
  constructor() {
    this.root = document.getElementById('boot');
    this.text = document.getElementById('boot-text');
    this.bar = document.getElementById('boot-bar');
  }

  /** Mostra a etapa e devolve o controle ao navegador para ela aparecer antes do trabalho pesado. */
  async progress(name, index, total) {
    this.text.textContent = LABELS[name] ?? name;
    this.bar.value = index / total;
    await new Promise((resolve) => setTimeout(resolve));
  }

  done() {
    this.bar.value = 1;
    this.root.classList.add('done');
  }

  fail(message) {
    this.root.classList.remove('done');
    this.root.classList.add('error');
    this.root.setAttribute('role', 'alert');
    this.text.textContent = message;
  }

  notice(message) {
    if (message) {
      this.root.classList.remove('done');
      this.text.textContent = message;
    } else this.root.classList.add('done');
  }
}
