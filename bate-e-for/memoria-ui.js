// Tela "Memória e jogadores" (fora da realidade mista, onde dá para digitar):
// cadastro de jogadores, consulta das partidas antigas, exportar/importar, backups, compactar, verificar e apagar.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const data = (t) => (t ? new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '–');
const pct = (x) => (x == null ? '–' : `${Math.round(100 * x)}%`);
const TAG = { validado: ['val', 'conhecimento validado'], padrao: ['', 'padrão estatístico'], hipotese: ['hip', 'hipótese'], previsao: ['hip', 'previsão'] };
const MB = (b) => (b == null ? '?' : `${(b / 1048576).toFixed(1)} MB`);

export function ligarTelaMemoria(acervo, partida) {
  let limite = 20;
  const saida = (t) => { $('memSaida').textContent = t; };
  async function atualizar() {
    const st = await acervo.estatisticas();
    const c = st.contagem;
    const esp = st.espaco ? `${MB(st.espaco.usage)} usados de ${MB(st.espaco.quota)} disponíveis` : 'espaço: desconhecido';
    const cal = st.calibracao;
    $('memResumo').innerHTML = [
      `<b>${c.indice}</b> partidas · <b>${c.jogadores}</b> jogadores · <b>${c.conhecimento}</b> conhecimentos · ${esp} · guardado em ${st.motor === 'indexeddb' ? 'IndexedDB (sem limite fixo)' : 'memória temporária'}`,
      `Último backup: ${st.ultimoBackup ? data(st.ultimoBackup.em) : 'nenhum'} · pendentes para arquivar: ${partida.pendentes().length}`,
      cal?.n ? `Previsões conferidas: ${cal.n} · erro médio (Brier) ${cal.brierMedio.toFixed(3)} · previsto ${pct(cal.previsto / cal.n)}, aconteceu ${pct(cal.aconteceu / cal.n)} · você seguiu ${cal.seguidas} de ${cal.total} recomendações` : 'Previsões conferidas: ainda nenhuma',
    ].join('<br>');
    $('memBackupN').value = acervo.config.backupCadaPartidas;

    const jogs = await acervo.listarJogadores();
    const blocos = [];
    for (const j of jogs) {
      const p = j.perfil, n = p.compras.lixo + p.compras.monte;
      const ks = (await acervo.listarConhecimento({ sobre: j.nome })).filter((k) => k.ativo);
      blocos.push(`<div class="item"><div><b>${esc(j.nome)}</b> <small>${p.partidas} partida(s) · pega do lixo ${n ? pct(p.compras.lixo / n) : '–'} em ${n} compras · bateu ${p.batidas}× · for ${p.fors}× · última: ${data(j.ultimaPartida)}</small>${ks.map((k) => `<small>${esc(k.texto)}<span class="tag ${TAG[k.tipo]?.[0] ?? ''}">${TAG[k.tipo]?.[1] ?? k.tipo}</span> <span style="opacity:.7">(${k.observacoes ?? '–'} obs., confiança ${esc(k.confianca)})</span></small>`).join('')}</div><button class="alt perigo" data-excluir-jogador="${esc(j.nome)}">Excluir</button></div>`);
    }
    $('memJogadores').innerHTML = blocos.join('') || '<p class="nota">Nenhum jogador cadastrado.</p>';

    const parts = await acervo.listarPartidas({ limite });
    $('memPartidas').innerHTML = parts.map((x) => `<div class="item"><div><b>${data(x.fim)}</b> · ${x.jogadores.map(esc).join(', ')}<small>${x.eventos} jogadas · ${x.resultado.batedor ? `bateu: ${esc(x.resultado.batedor)}` : 'ninguém bateu'} · ${x.resultado.forDe ? `for: ${esc(x.resultado.forDe)}` : 'sem for'}${x.compactada ? ' · compactada' : ''}${x.aprendizado && !x.aprendizado.ok ? ` · não usada no aprendizado (${esc(x.aprendizado.motivo)})` : ''}</small></div><span><button class="alt" data-ver="${x.id}">Ver</button> <button class="alt perigo" data-excluir-partida="${x.id}">Excluir</button></span></div>`).join('')
      + (parts.length === limite ? '<button class="alt" data-mais>Mostrar mais</button>' : '') || '<p class="nota">Nenhuma partida guardada ainda.</p>';

    const bks = await acervo.listarBackups();
    $('memBackups').innerHTML = bks.map((b) => `<div class="item"><div>Backup ${data(b.criado)} <small>${esc(b.motivo)} · ${(b.tamanho / 1024).toFixed(0)} KB</small></div><button class="alt" data-restaurar="${b.id}">Restaurar</button></div>`).join('');
  }

  const confirma = (t) => window.confirm(t);
  $('abrirMemoria').addEventListener('click', async () => { $('memoria').hidden = false; saida(''); await partida.processarPendentes(); atualizar(); });
  $('fecharMemoria').addEventListener('click', () => { $('memoria').hidden = true; });
  $('memNovo').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await acervo.cadastrar($('memNome').value); $('memNome').value = ''; await partida.carregarContexto(); atualizar(); } catch (e) { saida(e.message); }
  });
  $('memBackupN').addEventListener('change', async () => { await acervo.configurar({ backupCadaPartidas: Math.max(0, +$('memBackupN').value || 0) }); atualizar(); });
  $('memImportar').addEventListener('change', async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    try { const r = await acervo.importar(JSON.parse(await f.text()), { modo: 'mesclar' }); saida(`Importado: ${r.importados} registros (perfis refeitos a partir das observações).`); }
    catch (e) { saida(`Não importei: ${e.message}`); }
    ev.target.value = ''; atualizar();
  });
  $('memoria').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.acao === 'exportar') {
        const d = await acervo.exportar();
        const url = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: `bate-e-for-memoria-${new Date().toISOString().slice(0, 10)}.json` });
        a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
        saida('Arquivo exportado.');
      }
      if (b.dataset.acao === 'backup') saida(`Backup criado: ${await acervo.criarBackup('manual')}`);
      if (b.dataset.acao === 'compactar') { const r = await acervo.compactar(); saida(`${r.compactadas} partida(s) compactada(s), ${(r.bytesEconomizados / 1024).toFixed(0)} KB economizados.`); }
      if (b.dataset.acao === 'verificar') { const r = await acervo.verificarIntegridade(); saida(r.ok ? `Tudo certo: ${r.verificados} registros conferidos.` : `Problemas:\n${r.problemas.map((p) => `${p.loja}/${p.id}: ${p.motivo}`).join('\n')}`); }
      if (b.dataset.acao === 'apagar' && confirma('Apagar todas as partidas e o aprendizado? (os cadastros ficam; faça um backup antes)')) { await acervo.apagarHistorico({ manterCadastro: true }); await partida.carregarContexto(); saida('Histórico apagado.'); }
      if (b.dataset.excluirJogador && confirma(`Excluir ${b.dataset.excluirJogador} e o perfil dele(a)? As partidas continuam guardadas.`)) { await acervo.excluirJogador(b.dataset.excluirJogador); await partida.carregarContexto(); }
      if (b.dataset.excluirPartida && confirma('Excluir esta partida? Os perfis serão refeitos sem ela.')) { await acervo.excluirPartida(b.dataset.excluirPartida); await partida.carregarContexto(); }
      if (b.dataset.restaurar && confirma('Restaurar este backup? O que foi guardado depois dele será substituído.')) { await acervo.restaurarBackup(b.dataset.restaurar); await partida.carregarContexto(); saida('Backup restaurado.'); }
      if (b.dataset.mais != null) limite += 20;
      if (b.dataset.ver) {
        const r = await acervo.reproduzir(b.dataset.ver); // só leitura: o que está gravado não muda
        const e = r.estado;
        const linhas = r.log.filter((x) => x.status === 'ok').map((x) => `${new Date(x.t).toLocaleTimeString('pt-BR')}  ${x.jogador != null ? e.jogadores[x.jogador] : ''} ${x.tipo} ${x.carta || (x.cartas || []).join(' ')}`);
        saida(`Partida de ${data(r.log.at(-1)?.t)} — ${e.jogadores.join(', ')}\nturnos ${e.turno} · ${e.batedor != null ? `bateu ${e.jogadores[e.batedor]}` : 'ninguém bateu'} · lixo final: ${e.lixo.join(' ')}\n\n${linhas.join('\n')}`);
        return;
      }
      atualizar();
    } catch (e) { saida(`Erro: ${e.message}`); }
  });
}
