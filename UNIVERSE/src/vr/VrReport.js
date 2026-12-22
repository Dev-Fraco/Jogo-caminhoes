/**
 * Diagnóstico do modo VR: o jogo confere a própria imagem dentro do visor e, na saída, conta o que aconteceu.
 * Nada é enviado a lugar nenhum: o texto só aparece na página.
 */
import * as THREE from 'three';

const KEY = 'universe.vr.ok', $ = (id) => document.getElementById(id);
const remembered = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

export class VrReport {
  constructor() { this.frames = 0; this.lost = 0; this.ms = 0; this.errors = []; this.notes = []; this.scene = this.output = 'não conferida'; }
  error(e) { const m = String(e?.message ?? e).slice(0, 200); if (!this.errors.includes(m) && this.errors.length < 4) this.errors.push(m); }

  /** A imagem HDR do olho tem alguma luz? Lê uma linha no meio: chamar poucas vezes, porque a leitura espera a placa de vídeo. */
  checkScene({ renderer, target }) {
    const w = target.width, data = new Uint16Array(4 * w);
    renderer.readRenderTargetPixels(target, 0, target.height >> 1, w, 1, data);
    let lit = 0; for (let i = 0; i < w; i++) if (THREE.DataUtils.fromHalfFloat(data[4 * i]) + THREE.DataUtils.fromHalfFloat(data[4 * i + 1]) + THREE.DataUtils.fromHalfFloat(data[4 * i + 2]) > 1e-5) lit++;
    this.scene = lit ? 'com imagem' : 'preta'; return lit > 0;
  }
  /** O mesmo no quadro do visor, que precisa estar ligado como destino. @returns {boolean|null} null = o navegador não deixa ler */
  checkOutput(gl, { x, y, width, height }) {
    while (gl.getError()) { /* erros antigos */ }
    this.status = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE ? 'completo' : 'incompleto';
    const data = new Uint8Array(4 * width); gl.readPixels(x, y + (height >> 1), width, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
    const e = gl.getError(); if (e) { this.output = `leitura recusada (${e})`; return null; }
    const lit = data.some((v, i) => i % 4 !== 3 && v > 2); this.output = lit ? 'com imagem' : 'preta'; return lit;
  }
  text(app, layer) {
    const { profile, pipeline, caps } = app;
    return [`Perfil: ${profile.name}`, `Placa: ${caps.gpu}`, `Navegador: ${navigator.userAgent.match(/OculusBrowser\/[\d.]+|Chrome\/[\d.]+/)?.[0] ?? 'outro'}`,
      `Quadros: ${this.frames}, ${this.ms ? Math.round((1000 * this.frames) / this.ms) : 0} por segundo, ${this.lost} sem posição da cabeça`,
      `Olho: ${pipeline.renderWidth}×${pipeline.renderHeight}; visor: ${layer ? `${layer.framebufferWidth}×${layer.framebufferHeight}` : 'sem quadro'} ${this.status ?? ''}`,
      `Cena: ${this.scene}; saída: ${this.output}`, ...this.notes, ...this.errors.map((e) => `Erro: ${e}`)].join('\n');
  }
  /** Depois da primeira confirmação de que a imagem apareceu, só volta se houver problema. */
  show(text) {
    if (remembered() && !this.errors.length && !this.notes.length) return;
    $('vr-report-text').textContent = text; const d = $('vr-report'); if (!d.open) d.showModal();
  }
}
export function bindReport() {
  const d = $('vr-report');
  $('vr-report-ok').addEventListener('click', () => { try { localStorage.setItem(KEY, '1'); } catch { /* armazenamento bloqueado */ } d.close(); });
  $('vr-report-safe').addEventListener('click', () => { const u = new URL(location.href); u.searchParams.set('vr', 'compativel'); u.searchParams.delete('q'); location.href = u.href; });
}
