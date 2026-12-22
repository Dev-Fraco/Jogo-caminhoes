/**
 * ORION, a assistente de bordo. Funciona sem internet e sem modelo de linguagem: reconhece pedidos por regras e responde
 * com os dados reais do voo e do catálogo. Quando não entende, diz isso. Lógica pura: não toca no DOM.
 */
import { DEPOT, STATION } from '../data/places.js';
import { C, LY } from '../core/constants.js';
import { length } from '../core/vec3.js';
import { BODIES } from '../data/bodies.js';
import { FACTS } from '../data/facts.js';
import { describe } from '../data/describe.js';
import { STAR_SYSTEMS, SYSTEM_BY_ID } from '../data/starSystems.js';
import { WARP_FACTORS } from '../travel/regimes.js';
import { crossingSeconds } from '../travel/crossing.js';
import { formatDistance, formatDuration, formatLatLon, formatNumber, formatSpeed } from '../ui/format.js';

export const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ,.]/g, ' ').replace(/\s+/g, ' ').trim();
const SYSTEM_ALIAS = { 'sistema solar': 'sol', 'nosso sistema': 'sol', 'casa': 'sol', 'alpha centauri': 'alfacen', 'alfa do centauro': 'alfacen', 'barnard': 'barnard', 'epsilon eridani': 'epseri', 'trappist': 'trappist1', 'cancri': 'cancri55', 'pegasi': 'peg51' };
const ALIAS = { 'mimas': 'mimas', 'planeta vermelho': 'mars', 'calisto': 'callisto', 'reia': 'rhea', 'marte': 'mars' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** "o Sol", "a Terra", "Marte": artigo conforme o uso em português. */
const ARTICLE = { sun: 'o', earth: 'a', moon: 'a' };
const the = (b) => (b.station ? `a ${b.name}` : b.spot ? 'o depósito em Jezero' : b.gate ? `a b${b.name.slice(1)}` : b.starSystem ? (b.id === 'sol' ? 'o Sistema Solar' : b.name) : b.twin ? `o ${b.name.toLowerCase().replace(/ (terra|saturno|marte|netuno)$/, (m) => ` ${cap(m.trim())}`)}` : ARTICLE[b.id] ? `${ARTICLE[b.id]} ${b.name}` : b.name);
const of = (b) => { const t = the(b); return t.startsWith('o ') ? `do ${t.slice(2)}` : t.startsWith('a ') ? `da ${t.slice(2)}` : `de ${t}`; };
const to = (b) => { const t = the(b); return t.startsWith('o ') ? `ao ${t.slice(2)}` : t.startsWith('a ') ? `à ${t.slice(2)}` : `a ${t}`; };

const lightYears = (d) => `${formatNumber(d / LY, d < 100 * LY ? 1 : 0)} anos-luz`;

export const SUGGESTIONS = ['Onde estou?', 'O que é este lugar?', 'Quanto falta?', 'Leve-me a Saturno', 'Que estrelas posso visitar?', 'O que você sabe fazer?'];

export class Orion {
  /** @param {{system, flight, navigation, clock, bus, aligning:()=>boolean, walking:()=>boolean, launching:()=>boolean}} ship */
  constructor(ship) {
    this.ship = ship;
    const longest = (list) => list.sort((a, b) => b[0].length - a[0].length);
    // Os astros de todos os sistemas têm nomes diferentes: dá para citar qualquer um, de qualquer lugar.
    this.names = longest([...BODIES, ...STAR_SYSTEMS.flatMap((s) => s.bodies)].map((b) => [plain(b.name), b.id]).concat(Object.entries(ALIAS)));
    this.systems = longest(STAR_SYSTEMS.map((s) => [plain(s.name), s.id]).concat(Object.entries(SYSTEM_ALIAS)));
    this.visited = new Set(ship.journal?.bodies ?? ['earth']); this.lastPlace = null;
    const { bus } = ship, say = (text) => bus.emit('orion:say', { text });
    bus.on('launch:phase', ({ phase }) => { if (phase === 'concluida') say('Estamos no espaço. Se quiser um destino, é só pedir: “leve-me à Lua”, por exemplo.'); });
    bus.on('flight:frame-changed', ({ to: id }) => {
      const b = ship.system.body(id);
      if (this.visited.has(id) || b.shines) return;
      this.visited.add(id); say(`Chegamos à vizinhança ${of(b)}. ${this.#facts(b)}`);
    });
    bus.on('flight:wormhole', ({ to: id, duration, system }) => {
      this.visited.add(ship.system.place(id).anchor);
      say(`Entramos. A travessia ${system ? `até ${the(this.#system(system))} ` : ''}dura ${Math.round(duration)} segundos. A nave se guia sozinha aqui dentro.`);
    });
    bus.on('flight:wormhole-exit', ({ from, to: id }) => {
      const { system } = ship, b = system.body(system.place(id).anchor), home = system.systemOf(b.id);
      if (home === system.systemOf(system.place(from).anchor)) say(`Travessia feita. Estamos perto ${of(b)}. Lembrando: buracos de minhoca são ficção do jogo.`);
      else if (home === 'sol') say(`Travessia feita. Estamos de volta ao Sistema Solar, perto ${of(b)}.`);
      else say(`Chegamos a ${system.systemName(home)}, a ${lightYears(system.systemDistance('sol', home))} do Sol. ${SYSTEM_BY_ID[home].intro}`);
    });
    bus.on('flight:warp-changed', ({ active, reason }) => { if (!active && reason === 'chegada') say('Saímos da dobra. O destino está à frente; a aproximação agora é sua.'); });
  }

  #system(id) { const { system } = this.ship; return { id, name: system.systemName(id), starSystem: true }; }
  #facts(b) { return FACTS[b.id] ?? (b.system ? `${describe(b).join('. ')}.` : ''); }

  /** Astro, boca ou sistema estelar citados no texto. */
  #find(q) {
    if (this.ship.system.active === 'sol') { if (/\b(estacao|iss)\b/.test(q)) return STATION; if (/amostra|robo|perseverance|jezero|deposito|tubos?\b/.test(q)) return DEPOT; }
    if (/boca estelar/.test(q)) return this.ship.system.gates[this.ship.system.active];
    if (/buracos? negros?/.test(q)) return this.#system(this.#named(this.systems, q) ?? 'sgra');
    if (/buraco|minhoca|wormhole/.test(q)) {
      const all = this.ship.system.wormholes, named = this.#body(q);
      if (named) return all.find((w) => this.ship.system.place(w.twin).anchor === named) ?? all.find((w) => w.anchor === named) ?? null;
      return this.#nearestHole();
    }
    const id = this.#body(q), other = this.#named(this.systems, q);
    // "TRAPPIST-1 e" é o planeta; "TRAPPIST-1" é o sistema, a não ser que já se esteja nele.
    if (other && (!id || (other !== this.ship.system.active && this.ship.system.body(id).shines))) return other === this.ship.system.active && other !== 'sol' ? this.ship.system.star : this.#system(other);
    if (id) return this.ship.system.body(id);
    if (/\b(este lugar|esse lugar|este planeta|esta lua|este astro|aqui|abaixo)\b/.test(q)) return this.ship.system.body(this.ship.flight.frameId);
    if (/\b(destino|la|ele|ela)\b/.test(q) && (this.lastPlace || this.ship.navigation.targetId)) return this.ship.system.place(/\b(ele|ela|la)\b/.test(q) && this.lastPlace ? this.lastPlace : this.ship.navigation.targetId);
    return null;
  }
  #body(q) { return this.#named(this.names, q); }
  #named(list, q) { return list.find(([n]) => new RegExp(`(^| )${n}( |$|[,.])`).test(q))?.[1] ?? null; }
  #distance(p) {
    const { system, flight, clock } = this.ship, t = clock.t, here = flight.universal(t);
    if (p.starSystem) return here.distanceTo(system.origins[p.id]);
    return Math.max(0, here.distanceTo(system.positionOf(p.id, t)) - p.radius);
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
    if (has(/ajuda|sabe fazer|pode fazer|comandos|como funciona/)) return 'Posso definir destino e alinhar (“leve-me a Titã”), ligar a dobra, dizer onde estamos, distância, chegada, velocidade, data, falar de cada astro, comparar seu peso (“quanto pesa 70 kg em Marte”), listar luas, achar buracos de minhoca, levar a outras estrelas (“leve-me a Alfa Centauri”), contar o que já visitamos, abrir resumos (“resumo de Andrômeda”), abrir o mapa e parar a nave.';
    if (has(/^(oi|ola|bom dia|boa tarde|boa noite|e ai|alo)\b/) && q.length < 24) return 'Olá. Para onde vamos?';
    if (has(/obrigad|valeu/)) return 'Às ordens.';
    if (has(/\bresumos?\b|\bresum[ae]\b/) && this.ship.summaries) {
      const { summaries } = this.ship, id = (place && (place.starSystem ? (place.id === 'sol' ? 'astro:sun' : `sistema:${place.id}`) : summaries.idOf(place.id))) || summaries.find(q, plain) || summaries.situation()[0];
      bus.emit('command:summary', { id }); return `${summaries.topic(id).title}: ${summaries.topic(id).text[0]}`;
    }
    if (has(/ja (visit|fomos|fui|conhec|vi)|visitamos|diario|descobertas/)) return this.#journal();
    if (has(/\b(que|quais|qual|lista\w*|outras?|mostr\w*)\b.*\b(estrelas?|sistemas?)\b/) && !place) return this.#stars();
    if (has(/\bmapa\b/)) { bus.emit('command:map-toggle'); return 'Mapa na tela.'; }
    if (has(/\b(pes[oa]|pesa|pesaria|pesar)\b/) && place && !place.twin && !place.spot && !place.starSystem) {
      const kg = Number(/(\d+([.,]\d+)?)/.exec(q)?.[1]?.replace(',', '.') ?? 70), g = place.gm / place.radius ** 2;
      const solid = !['gas', 'nuvens'].includes(place.look) && !place.shines;
      return `A gravidade ${of(place)} é ${formatNumber(g, 2)} m/s². Uma balança que marca ${formatNumber(kg, 0)} kg na Terra marcaria ${formatNumber(kg * g / 9.81, g < 0.1 ? 3 : 1)} kg lá${solid ? '' : ', se houvesse onde pisar'}.`;
    }
    if (has(/\b(deslig\w*|sai\w*|pare|parar|desativ\w*)\b.*dobra/)) { if (!flight.warp) return 'A dobra já está desligada.'; bus.emit('command:warp-toggle'); return 'Dobra desligada.'; }
    if (has(/\b(pare|parar|para tudo|freie|frear|zerar? potencia|corte|cortar)\b/) && !place) { if (flight.warp) bus.emit('command:warp-toggle'); bus.emit('command:throttle-zero'); return 'Potência em zero. Com a assistência ligada, a nave freia sozinha.'; }
    if (has(/\b(leve|leva|levar|voltar|volte|volta|ir|vamos|va|vai|siga|rumo|viajar|destino|alinh\w*|aponte|apontar|mire)\b/) && place && !has(/quanto|quando|qual|distancia|falta/)) return this.#go(place, has(/dobra|5x|cinco vezes|rapido/));
    if (has(/dobra|vezes a (velocidade da )?luz/) && !has(/\b(o que|como|explique)\b/)) return this.#warp(has(/\b500\b|5\d\dx|quinhentas/) ? 2 : has(/\b50x?\b|cinquenta/) ? 1 : has(/\b5x?\b|cinco/) ? 0 : null);
    if (has(/\b(decol\w*|lancar|lancamento|contagem)\b/)) { if (!flight.landed) return 'Já estamos em voo.'; bus.emit('command:launch'); return 'Contagem iniciada.'; }
    if (has(/\b(levant\w*|andar|caminhar|sentar|dormitorio)\b/)) { const w = this.ship.walking(); bus.emit('command:stand-toggle'); return w ? 'Se você estiver perto da poltrona, pode assumir os comandos.' : 'Pode andar. A nave mantém o rumo. O dormitório fica depois da sala comum.'; }
    if (has(/onde (estou|estamos|a gente)|localizacao|posicao atual|nossa posicao/)) return this.#where();
    if (has(/quanto (falta|tempo)|quando chega|chegada|que horas chegamos/)) return this.#eta(place);
    if (has(/distancia|quao longe|a que distancia|longe/)) { const p = place ?? (navigation.targetId && system.place(navigation.targetId)); if (!p) return 'Distância até onde?'; const d = this.#distance(p); return `Estamos a ${formatDistance(d)} ${of(p)}. A luz leva ${formatDuration(d / C)} nesse trecho.`; }
    if (has(/velocidade|quao rapido/) && !has(/luz/)) { const v = length(flight.velocityRelativeTo(flight.frameId, clock.t)); return flight.warp ? `Em dobra, a ${formatSpeed(flight.warp.speed)}. É ficção: nada conhecido passa da luz.` : `${cap(formatSpeed(v))} em relação ${to(system.body(flight.frameId))}.`; }
    if (has(/\b(data|hora|horas|dia e hoje|que dia)\b/)) return `A bordo são ${clock.date().toISOString().slice(0, 16).replace('T', ', ')} UTC. O tempo passa no ritmo normal: não há aceleração.`;
    if (has(/\bplanetas\b/)) {
      const id = place?.starSystem ? place.id : system.systemOf(place?.id ?? flight.frameId), bodies = id === 'sol' ? BODIES : SYSTEM_BY_ID[id].bodies, list = bodies.filter((b) => b.kind.includes('planeta') || b.look === 'gas');
      return list.length ? `Planetas em ${system.systemName(id)}: ${list.map((b) => b.name).join(', ')}.` : `Nenhum planeta confirmado em ${system.systemName(id)}.`;
    }
    if (has(/\bluas\b|satelites/)) {
      const host = place?.kind ? place : system.body(flight.frameId), moons = system.bodies.filter((b) => b.parent === host.id && b.kind === 'satélite natural');
      return moons.length ? `Luas ${of(host)} que dá para visitar aqui: ${moons.map((m) => m.name).join(', ')}.` : `${cap(the(host))} não tem lua no meu catálogo.`;
    }
    if (has(/mais (perto|proxim)/) || has(/perto de (mim|nos)|por perto/)) {
      const near = system.bodies.filter((b) => b.id !== flight.frameId).map((b) => [b, this.#distance(b)]).sort((a, b) => a[1] - b[1]).slice(0, 3);
      return `Depois ${of(system.body(flight.frameId))}, o mais perto é ${near.map(([b, d]) => `${b.name}, a ${formatDistance(d)}`).join('; depois ')}.`;
    }
    if (has(/buraco|minhoca/) && !place?.starSystem) { const w = place ?? this.#nearestHole(); return `${cap(the(w))} está a ${formatDistance(this.#distance(w))}. Sai perto ${of(system.body(system.place(w.twin).anchor))}. É ficção: nenhum foi observado até hoje. Quer ir? Diga “leve-me ao buraco de minhoca”.`; }
    if (has(/cinturao|asteroide/)) return 'O cinturão fica entre Marte e Júpiter. O catálogo da JPL tem quase 900 mil asteroides numerados; no mapa estão os mais brilhantes, em posição real. Apesar do desenho, é quase vazio: dá para cruzar sem ver nenhum.';
    if (has(/pous\w*|aterriss\w*/)) return 'Esta nave não pousa em outros astros. Podemos sobrevoar bem baixo.';
    if (has(/\b(acoplar?|acople|desacoplar?|desacople|buscar?|busque|pegar?|pegue|icar?|ice|entregar?|entregue)\b/) && this.ship.act) {
      const leave = has(/desacopl/); if (leave !== !!(flight.docked && !this.ship.mission.cargo) && has(/acopl/)) return leave ? (flight.docked ? 'Antes, entregue as amostras.' : 'Não estamos acoplados.') : flight.docked ? 'Já estamos acoplados.' : this.ship.act() ? 'Entendido.' : 'Longe demais. Chegue a menos de 3 km da estação.';
      return this.ship.act() ? 'Entendido.' : 'Daqui não dá. Chegue mais perto e pare a nave.';
    }
    if (has(/manutencao|consertar|conserto|tarefa/)) { const due = this.ship.work?.pending ?? []; return due.length ? `Precisa de manutenção: ${due.map((j) => j.name.toLowerCase()).join(', ')}. Levante e vá até a luz âmbar.` : 'Tudo em dia. No laboratório há a tela do telescópio e a estante de amostras.'; }
    if (has(/\bmiss(ao|oes)\b/) && this.ship.mission) return `${this.ship.mission.line}. Diga “leve-me ao depósito” ou “leve-me à estação”.`;
    if (has(/combustivel|oxigenio/)) return 'Não precisa se preocupar com isso: não há limite de combustível nem de oxigênio.';
    if (has(/\b(ufo|ovni|et|alienigena|extraterrestre)s?\b/)) return 'Não há nenhuma evidência confirmada de vida fora da Terra. Continuo de olho.';
    if (place) return this.#about(place);
    if (has(/o que e|me fale|fale sobre|conte|curiosidade/)) return this.#about(system.body(flight.frameId));
    return 'Não entendi. Tente “onde estou?”, “fale de Júpiter” ou “leve-me a Saturno”.';
  }

  #go(p, warp) {
    const { bus, flight, navigation, aligning, system } = this.ship, home = p.starSystem ? p.id : p.twin || p.spot ? system.active : system.systemOf(p.id);
    if (flight.transit) return 'Estamos dentro do buraco de minhoca. Peça de novo quando sairmos.';
    if (home !== system.active) return this.#goStar(home);
    if (p.starSystem) return `Já estamos no ${p.name}.`;
    if (p.id === flight.frameId && this.#distance(p) < 1e5) return `Já estamos ${ARTICLE[p.id] === 'a' ? 'na' : ARTICLE[p.id] === 'o' ? 'no' : 'em'} ${p.name}.`;
    if (navigation.targetId !== p.id) bus.emit('command:target-set', { id: p.id });
    const d = formatDistance(this.#distance(p));
    if (flight.landed || this.ship.launching()) return `Destino: ${the(p)}, a ${d}. Quando estivermos no espaço, peça de novo e eu alinho a nave.`;
    if (!aligning()) bus.emit('command:align-target');
    if (warp) return `Destino: ${the(p)}, a ${d}. Alinhando. Quando o nariz estiver no alvo, diga “dobra”, “dobra 50” ou “dobra 500”.`;
    return `Destino: ${the(p)}, a ${d}. Alinhando o nariz. A potência é com você.`;
  }
  /** Outra estrela: só pela boca estelar. */
  #goStar(id) {
    const { bus, flight, system, aligning } = this.ship, s = this.#system(id), distance = system.systemDistance(system.active, id), gate = system.gates[system.active];
    bus.emit('command:gate-set', { system: id }); bus.emit('command:target-set', { id: gate.id });
    const go = `A boca estelar agora leva a ${id === 'sol' ? 'o Sistema Solar' : s.name}`.replace(' a o ', ' ao ') + `, a ${lightYears(distance)}. A travessia dura ${Math.round(crossingSeconds(distance))} segundos.`;
    if (flight.landed || this.ship.launching()) return `${go} Quando estivermos no espaço, peça de novo e eu alinho a nave.`;
    if (!aligning()) bus.emit('command:align-target');
    return `${go} Ela está a ${formatDistance(this.#distance(gate))} daqui. Alinhando o nariz.`;
  }
  #stars() {
    const { system } = this.ship, near = STAR_SYSTEMS.filter((s) => s.id !== system.active).map((s) => [s, system.systemDistance(system.active, s.id)]).sort((a, b) => a[1] - b[1]);
    return `Dá para visitar ${near.length} lugares pela boca estelar: estrelas, buracos negros, nebulosas e galáxias. As mais próximas daqui: ${near.slice(0, 4).map(([s, d]) => `${s.name}, a ${lightYears(d)}`).join('; ')}. A lista completa abre com a tecla B ou no botão Viajar.`;
  }
  #journal() {
    const { journal, system } = this.ship; if (!journal) return 'O diário não está disponível.';
    const s = journal.summary(), others = [...journal.systems].filter((id) => id !== 'sol').map((id) => system.systemName(id)), bodies = [...journal.bodies].filter((id) => id !== 'earth').map((id) => system.body(id).name);
    return `Já passamos por ${s.systems} de ${s.totalSystems} sistemas${others.length ? `: ${others.join(', ')}` : ', só o nosso por enquanto'}. ${bodies.length ? `Astros vistos de perto: ${bodies.slice(-12).join(', ')}.` : 'Nenhum astro visto de perto ainda, além da Terra.'}`;
  }
  #warp(level) {
    const { bus, flight, clock } = this.ship, change = level !== null && level !== flight.warpLevel; if (change) flight.setWarpLevel(level);
    if (flight.warp && change) return `Dobra a até ${WARP_FACTORS[level]} vezes a luz.`;
    if (flight.warp) return `Já estamos em dobra, a ${formatSpeed(flight.warp.speed)}.`;
    const why = this.ship.launching() ? 'pouso' : flight.warpBlock(clock.t);
    if (why) return { acoplada: 'Primeiro precisamos desacoplar da estação.', pouso: 'Só depois de decolar.', altitude: 'Ainda estamos baixos demais. Suba mais um pouco.', obstaculo: 'Há um astro bem à frente. Aponte para o espaço livre primeiro.', travessia: 'Aqui dentro, não. Espere sairmos do outro lado.' }[why];
    bus.emit('command:warp-toggle');
    return `Dobra ligada: até ${WARP_FACTORS[flight.warpLevel]} vezes a velocidade da luz. Ela freia sozinha perto de um astro.`;
  }
  #where() {
    const { flight, system, clock } = this.ship, b = system.body(flight.frameId), t = clock.t;
    if (flight.transit) return `Dentro de um buraco de minhoca. Saímos em ${Math.ceil(flight.transit.duration - flight.transit.t)} segundos.`;
    const star = system.star, sun = flight.universal(t).distanceTo(system.state(star.id, t).position), away = system.active === 'sol' ? '' : ` O Sol ficou a ${lightYears(system.systemDistance('sol', system.active))}.`;
    if (b.shines && system.active !== 'sol') return `Em ${system.systemName(system.active)}, a ${formatDistance(this.#distance(b))} ${of(b)}.${away}`;
    if (b.id === 'sun') { const near = system.bodies.filter((x) => x.id !== 'sun').map((x) => [x, this.#distance(x)]).sort((a, c) => a[1] - c[1])[0]; return `No espaço entre os planetas, a ${formatDistance(sun)} do Sol. O astro mais perto é ${the(near[0])}, a ${formatDistance(near[1])}.`; }
    const h = flight.altitude(t), at = h < 3 * b.radius ? `, sobre ${formatLatLon(system.latLon(b.id, flight.offset.toMeters(), t)).replace(/ {2}/, ' e ')}` : '';
    return `${flight.landed ? 'Na plataforma, n' : 'N'}a vizinhança ${of(b)}, a ${formatDistance(h)} de altitude${at}. ${cap(the(star))} está a ${formatDistance(sun)}.${away}`;
  }
  #eta(place) {
    const { navigation, flight, clock } = this.ship;
    if (place && place.id !== navigation.targetId) { const d = this.#distance(place); return `Até ${the(place)} são ${formatDistance(d)}. ${this.ship.system.systemOf(place.starSystem || place.twin || place.spot ? this.ship.system.star.id : place.id) !== this.ship.system.active || place.starSystem ? 'O caminho até lá é a boca estelar.' : `Em dobra, a 5× a luz, seriam uns ${formatDuration(d / (5 * C))}.`}`; }
    const s = navigation.solution(flight, clock.t);
    if (!s) return 'Não há destino definido.';
    const p = this.ship.system.place(s.id);
    if (!Number.isFinite(s.eta)) return `Faltam ${formatDistance(s.surfaceDistance)} até ${the(p)}, mas não estamos nos aproximando.`;
    return `Faltam ${formatDistance(s.surfaceDistance)} até ${the(p)}. Neste ritmo, ${formatDuration(s.eta)}.`;
  }
  #about(p) {
    if (p.starSystem) return p.id === 'sol' ? 'O Sistema Solar é a nossa casa: o Sol, oito planetas e as luas deles.' : `${p.name}, a ${lightYears(this.ship.system.systemDistance('sol', p.id))} do Sol. ${SYSTEM_BY_ID[p.id].intro} Quer ir? Diga “leve-me a ${p.name}”.`;
    if (p.spot) return `${p.name}. ${p.info} ${p.note}.`;
    if (p.twin) return `${cap(the(p))}: ficção do jogo. Sai perto ${of(this.ship.system.body(this.ship.system.place(p.twin).anchor))}, e está a ${formatDistance(this.#distance(p))}.`;
    return `${p.name}, ${p.kind}. ${this.#facts(p)}${p.surface ? ` O que você vê: ${p.surface[0].toLowerCase()}${p.surface.slice(1)}.` : ''}`;
  }
}
