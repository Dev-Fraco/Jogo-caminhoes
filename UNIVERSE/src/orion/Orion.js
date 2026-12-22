/**
 * ORION, a assistente de bordo. Funciona sem internet e sem modelo de linguagem: reconhece pedidos por regras e responde
 * com os dados reais do voo e do catálogo. Quando não entende, diz isso. Lógica pura: não toca no DOM.
 */
import { C } from '../core/constants.js';
import { length } from '../core/vec3.js';
import { FACTS } from '../data/facts.js';
import { formatDistance, formatDuration, formatLatLon, formatNumber, formatSpeed } from '../ui/format.js';

export const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ,.]/g, ' ').replace(/\s+/g, ' ').trim();
const ALIAS = { 'mimas': 'mimas', 'planeta vermelho': 'mars', 'calisto': 'callisto', 'reia': 'rhea', 'marte': 'mars' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** "o Sol", "a Terra", "Marte": artigo conforme o uso em português. */
const ARTICLE = { sun: 'o', earth: 'a', moon: 'a' };
const the = (b) => (b.twin ? `o ${b.name.toLowerCase().replace(/ (terra|saturno|marte|netuno)$/, (m) => ` ${cap(m.trim())}`)}` : ARTICLE[b.id] ? `${ARTICLE[b.id]} ${b.name}` : b.name);
const of = (b) => { const t = the(b); return t.startsWith('o ') ? `do ${t.slice(2)}` : t.startsWith('a ') ? `da ${t.slice(2)}` : `de ${t}`; };
const to = (b) => { const t = the(b); return t.startsWith('o ') ? `ao ${t.slice(2)}` : t.startsWith('a ') ? `à ${t.slice(2)}` : `a ${t}`; };

export const SUGGESTIONS = ['Onde estou?', 'O que é este lugar?', 'Quanto falta?', 'Leve-me a Saturno', 'O que você sabe fazer?'];

export class Orion {
  /** @param {{system, flight, navigation, clock, bus, aligning:()=>boolean, walking:()=>boolean, launching:()=>boolean}} ship */
  constructor(ship) {
    this.ship = ship;
    this.names = [...ship.system.bodies, ...ship.system.wormholes].filter((b) => !b.twin).map((b) => [plain(b.name), b.id]).concat(Object.entries(ALIAS)).sort((a, b) => b[0].length - a[0].length);
    this.visited = new Set(['earth']); this.lastPlace = null;
    const { bus } = ship, say = (text) => bus.emit('orion:say', { text });
    bus.on('launch:phase', ({ phase }) => { if (phase === 'concluida') say('Estamos no espaço. Se quiser um destino, é só pedir: “leve-me à Lua”, por exemplo.'); });
    bus.on('flight:frame-changed', ({ to: id }) => {
      if (this.visited.has(id) || id === 'sun') return;
      this.visited.add(id); say(`Chegamos à vizinhança ${of(ship.system.body(id))}. ${FACTS[id] ?? ''}`);
    });
    bus.on('flight:wormhole', ({ to: id }) => { this.visited.add(ship.system.place(id).anchor); say(`Travessia feita. Estamos perto ${of(ship.system.body(ship.system.place(id).anchor))}. Lembrando: buracos de minhoca são ficção do jogo.`); });
    bus.on('flight:warp-changed', ({ active, reason }) => { if (!active && reason === 'chegada') say('Saímos da dobra. O destino está à frente; a aproximação agora é sua.'); });
  }

  /** Astro ou boca citados no texto. */
  #find(q) {
    if (/buraco|minhoca|wormhole/.test(q)) {
      const all = this.ship.system.wormholes, named = this.#body(q);
      if (named) return all.find((w) => this.ship.system.place(w.twin).anchor === named) ?? all.find((w) => w.anchor === named) ?? null;
      return this.#nearestHole();
    }
    const id = this.#body(q);
    if (id) return this.ship.system.body(id);
    if (/\b(este lugar|esse lugar|este planeta|esta lua|este astro|aqui|abaixo)\b/.test(q)) return this.ship.system.body(this.ship.flight.frameId);
    if (/\b(destino|la|ele|ela)\b/.test(q) && (this.lastPlace || this.ship.navigation.targetId)) return this.ship.system.place(/\b(ele|ela|la)\b/.test(q) && this.lastPlace ? this.lastPlace : this.ship.navigation.targetId);
    return null;
  }
  #body(q) { return this.names.find(([n]) => new RegExp(`(^| )${n}( |$|[,.])`).test(q))?.[1] ?? null; }
  #distance(p) {
    const { system, flight, clock } = this.ship, t = clock.t, here = flight.universal(t);
    return Math.max(0, here.distanceTo(p.twin ? system.wormholePosition(p.id, t) : system.state(p.id, t).position) - p.radius);
  }
  #nearestHole() { return [...this.ship.system.wormholes].sort((a, b) => this.#distance(a) - this.#distance(b))[0]; }

  /** @returns {string} resposta; comandos são executados pelo barramento */
  ask(text) {
    const q = plain(text);
    if (!q) return 'Pode falar.';
    const place = this.#find(q), answer = this.#route(q, place);
    if (place) this.lastPlace = place.id;
    return answer;
  }

  #route(q, place) {
    const { bus, flight, system, navigation, clock } = this.ship, has = (r) => r.test(q);
    if (has(/\b(quem|oque|o que) (e|es) (voce|vc|tu|orion)\b|seu nome|inteligencia artificial/)) return 'Sou a ORION, a assistente desta nave. Funciono com regras e com os dados do voo, sem internet e sem modelo de linguagem, então entendo pedidos diretos melhor do que conversa.';
    if (has(/ajuda|sabe fazer|pode fazer|comandos|como funciona/)) return 'Posso definir destino e alinhar (“leve-me a Titã”), ligar a dobra, dizer onde estamos, distância, chegada, velocidade, data, falar de cada astro, comparar seu peso (“quanto pesa 70 kg em Marte”), listar luas, achar buracos de minhoca, abrir o mapa e parar a nave.';
    if (has(/^(oi|ola|bom dia|boa tarde|boa noite|e ai|alo)\b/) && q.length < 24) return 'Olá. Para onde vamos?';
    if (has(/obrigad|valeu/)) return 'Às ordens.';
    if (has(/\bmapa\b/)) { bus.emit('command:map-toggle'); return 'Mapa na tela.'; }
    if (has(/\b(pes[oa]|pesa|pesaria|pesar)\b/) && place && !place.twin) {
      const kg = Number(/(\d+([.,]\d+)?)/.exec(q)?.[1]?.replace(',', '.') ?? 70), g = place.gm / place.radius ** 2;
      const solid = !['gas', 'nuvens'].includes(place.look) && place.id !== 'sun';
      return `A gravidade ${of(place)} é ${formatNumber(g, 2)} m/s². Uma balança que marca ${formatNumber(kg, 0)} kg na Terra marcaria ${formatNumber(kg * g / 9.81, g < 0.1 ? 3 : 1)} kg lá${solid ? '' : ', se houvesse onde pisar'}.`;
    }
    if (has(/\b(deslig\w*|sai\w*|pare|parar|desativ\w*)\b.*dobra/)) { if (!flight.warp) return 'A dobra já está desligada.'; bus.emit('command:warp-toggle'); return 'Dobra desligada.'; }
    if (has(/\b(pare|parar|para tudo|freie|frear|zerar? potencia|corte|cortar)\b/) && !place) { if (flight.warp) bus.emit('command:warp-toggle'); bus.emit('command:throttle-zero'); return 'Potência em zero. Com a assistência ligada, a nave freia sozinha.'; }
    if (has(/\b(leve|leva|levar|ir|vamos|va|vai|siga|rumo|viajar|destino|alinh\w*|aponte|apontar|mire)\b/) && place && !has(/quanto|quando|qual|distancia|falta/)) return this.#go(place, has(/dobra|5x|cinco vezes|rapido/));
    if (has(/dobra|cinco vezes a luz/) && !has(/\b(o que|como|explique)\b/)) return this.#warp();
    if (has(/\b(decol\w*|lancar|lancamento|contagem)\b/)) { if (!flight.landed) return 'Já estamos em voo.'; bus.emit('command:launch'); return 'Contagem iniciada.'; }
    if (has(/\b(levant\w*|andar|caminhar|sentar|dormitorio)\b/)) { const w = this.ship.walking(); bus.emit('command:stand-toggle'); return w ? 'Se você estiver perto da poltrona, pode assumir os comandos.' : 'Pode andar. A nave mantém o rumo. O dormitório fica depois da sala comum.'; }
    if (has(/onde (estou|estamos|a gente)|localizacao|posicao atual|nossa posicao/)) return this.#where();
    if (has(/quanto (falta|tempo)|quando chega|chegada|que horas chegamos/)) return this.#eta(place);
    if (has(/distancia|quao longe|a que distancia|longe/)) { const p = place ?? (navigation.targetId && system.place(navigation.targetId)); if (!p) return 'Distância até onde?'; const d = this.#distance(p); return `Estamos a ${formatDistance(d)} ${of(p)}. A luz leva ${formatDuration(d / C)} nesse trecho.`; }
    if (has(/velocidade|quao rapido/) && !has(/luz/)) { const v = length(flight.velocityRelativeTo(flight.frameId, clock.t)); return flight.warp ? `Em dobra, a ${formatSpeed(flight.warp.speed)}. É ficção: nada conhecido passa da luz.` : `${cap(formatSpeed(v))} em relação ${to(system.body(flight.frameId))}.`; }
    if (has(/\b(data|hora|horas|dia e hoje|que dia)\b/)) return `A bordo são ${clock.date().toISOString().slice(0, 16).replace('T', ', ')} UTC. O tempo passa no ritmo normal: não há aceleração.`;
    if (has(/\bluas\b|satelites/)) {
      const host = place ?? system.body(flight.frameId), moons = system.bodies.filter((b) => b.parent === host.id && b.kind === 'satélite natural');
      return moons.length ? `Luas ${of(host)} que dá para visitar aqui: ${moons.map((m) => m.name).join(', ')}.` : `${cap(the(host))} não tem lua no meu catálogo.`;
    }
    if (has(/mais (perto|proxim)/) || has(/perto de (mim|nos)|por perto/)) {
      const near = system.bodies.filter((b) => b.id !== flight.frameId).map((b) => [b, this.#distance(b)]).sort((a, b) => a[1] - b[1]).slice(0, 3);
      return `Depois ${of(system.body(flight.frameId))}, o mais perto é ${near.map(([b, d]) => `${b.name}, a ${formatDistance(d)}`).join('; depois ')}.`;
    }
    if (has(/buraco|minhoca/)) { const w = place ?? this.#nearestHole(); return `${cap(the(w))} está a ${formatDistance(this.#distance(w))}. Sai perto ${of(system.body(system.place(w.twin).anchor))}. É ficção: nenhum foi observado até hoje. Quer ir? Diga “leve-me ao buraco de minhoca”.`; }
    if (has(/cinturao|asteroide/)) return 'O cinturão fica entre Marte e Júpiter. O catálogo da JPL tem quase 900 mil asteroides numerados; no mapa estão os mais brilhantes, em posição real. Apesar do desenho, é quase vazio: dá para cruzar sem ver nenhum.';
    if (has(/pous\w*|aterriss\w*/)) return 'Esta nave não pousa em outros astros. Podemos sobrevoar bem baixo.';
    if (has(/combustivel|oxigenio/)) return 'Não precisa se preocupar com isso: não há limite de combustível nem de oxigênio.';
    if (has(/\b(ufo|ovni|et|alienigena|extraterrestre)s?\b/)) return 'Não há nenhuma evidência confirmada de vida fora da Terra. Continuo de olho.';
    if (place) return this.#about(place);
    if (has(/o que e|me fale|fale sobre|conte|curiosidade/)) return this.#about(system.body(flight.frameId));
    return 'Não entendi. Tente “onde estou?”, “fale de Júpiter” ou “leve-me a Saturno”.';
  }

  #go(p, warp) {
    const { bus, flight, navigation, aligning } = this.ship;
    if (p.id === flight.frameId && this.#distance(p) < 1e5) return `Já estamos ${ARTICLE[p.id] === 'a' ? 'na' : ARTICLE[p.id] === 'o' ? 'no' : 'em'} ${p.name}.`;
    if (navigation.targetId !== p.id) bus.emit('command:target-set', { id: p.id });
    const d = formatDistance(this.#distance(p));
    if (flight.landed || this.ship.launching()) return `Destino: ${the(p)}, a ${d}. Quando estivermos no espaço, peça de novo e eu alinho a nave.`;
    if (!aligning()) bus.emit('command:align-target');
    if (warp) return `Destino: ${the(p)}, a ${d}. Alinhando. Quando o nariz estiver no alvo, diga “dobra” ou aperte 5.`;
    return `Destino: ${the(p)}, a ${d}. Alinhando o nariz. A potência é com você.`;
  }
  #warp() {
    const { bus, flight, clock } = this.ship;
    if (flight.warp) return `Já estamos em dobra, a ${formatSpeed(flight.warp.speed)}.`;
    const why = this.ship.launching() ? 'pouso' : flight.warpBlock(clock.t);
    if (why) return { pouso: 'Só depois de decolar.', altitude: 'Ainda estamos baixos demais. Suba mais um pouco.', obstaculo: 'Há um astro bem à frente. Aponte para o espaço livre primeiro.' }[why];
    bus.emit('command:warp-toggle');
    return 'Dobra ligada: até cinco vezes a velocidade da luz. Ela freia sozinha perto de um astro.';
  }
  #where() {
    const { flight, system, clock } = this.ship, b = system.body(flight.frameId), t = clock.t;
    const sun = flight.universal(t).distanceTo(system.state('sun', t).position);
    if (b.id === 'sun') { const near = system.bodies.filter((x) => x.id !== 'sun').map((x) => [x, this.#distance(x)]).sort((a, c) => a[1] - c[1])[0]; return `No espaço entre os planetas, a ${formatDistance(sun)} do Sol. O astro mais perto é ${the(near[0])}, a ${formatDistance(near[1])}.`; }
    const h = flight.altitude(t), at = h < 3 * b.radius ? `, sobre ${formatLatLon(system.latLon(b.id, flight.offset.toMeters(), t)).replace(/ {2}/, ' e ')}` : '';
    return `${flight.landed ? 'Na plataforma, n' : 'N'}a vizinhança ${of(b)}, a ${formatDistance(h)} de altitude${at}. O Sol está a ${formatDistance(sun)}.`;
  }
  #eta(place) {
    const { navigation, flight, clock } = this.ship;
    if (place && place.id !== navigation.targetId) { const d = this.#distance(place); return `Até ${the(place)} são ${formatDistance(d)}. Em dobra, a 5× a luz, seriam uns ${formatDuration(d / (5 * C))}.`; }
    const s = navigation.solution(flight, clock.t);
    if (!s) return 'Não há destino definido.';
    const p = this.ship.system.place(s.id);
    if (!Number.isFinite(s.eta)) return `Faltam ${formatDistance(s.surfaceDistance)} até ${the(p)}, mas não estamos nos aproximando.`;
    return `Faltam ${formatDistance(s.surfaceDistance)} até ${the(p)}. Neste ritmo, ${formatDuration(s.eta)}.`;
  }
  #about(p) {
    if (p.twin) return `${cap(the(p))}: ficção do jogo. Sai perto ${of(this.ship.system.body(this.ship.system.place(p.twin).anchor))}, e está a ${formatDistance(this.#distance(p))}.`;
    return `${p.name}, ${p.kind}. ${FACTS[p.id] ?? ''}${p.surface ? ` O que você vê: ${p.surface[0].toLowerCase()}${p.surface.slice(1)}.` : ''}`;
  }
}
