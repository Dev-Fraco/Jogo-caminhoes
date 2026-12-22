/**
 * Resumos: um texto curto por assunto (estrela, planeta, galáxia, buraco de minhoca, velocidade), escolhido pela situação da nave.
 * Lógica pura. Cada resumo diz o que é medido, o que é estimado e o que é ficção.
 * Fontes: as de facts.js e starSystems.js; galáxias: NASA, ESA, GRAVITY 2019, Sawala et al. 2025 (encontro com Andrômeda).
 */
import { AU, C, DAY, LY } from '../core/constants.js';
import { crossingSeconds } from '../travel/crossing.js';
import { REGIMES, WARP_SPEED } from '../travel/regimes.js';
import { formatDistance, formatDuration, formatNumber as nf, formatSpeed } from '../ui/format.js';
import { BODIES } from './bodies.js';
import { CATEGORY_LABEL } from './categories.js';
import { describe } from './describe.js';
import { FACTS } from './facts.js';
import MOONS from './orbits.json' with { type: 'json' };
import { STAR_BODY_BY_ID, STAR_SYSTEMS, SYSTEM_BY_ID } from './starSystems.js';

export const GROUPS = Object.freeze([['estrelas', 'Estrelas'], ['planetas', 'Planetas e luas'], ['galaxias', 'Galáxias'], ['buracos', 'Buracos de minhoca'], ['velocidades', 'Velocidades']]);
const YEAR_DAYS = { mercury: 87.97, venus: 224.7, earth: 365.26, mars: 686.98, jupiter: 4332.6, saturn: 10759, uranus: 30685, neptune: 60190, pluto: 90560, ceres: 1680, vesta: 1326 };
const lightYears = (d) => `${nf(d / LY, d < 100 * LY ? 1 : 0)} anos-luz`;
const EARTH = BODIES.find((b) => b.id === 'earth');

const GALAXIES = {
  'via-lactea': { title: 'Via Láctea', kind: 'Nossa galáxia, uma espiral barrada', text: ['É a galáxia onde estamos. O Sol é uma entre 100 e 400 bilhões de estrelas, num disco achatado com uma barra no meio. A faixa clara que se vê no céu escuro é esse disco, visto de dentro.', 'Todas as estrelas que você pode visitar neste jogo ficam nela, e bem perto de nós na escala da galáxia.'],
    facts: [['Tamanho do disco', 'cerca de 100 mil anos-luz'], ['Do Sol ao centro', 'cerca de 26,7 mil anos-luz'], ['Uma volta do Sol', 'cerca de 230 milhões de anos'], ['Velocidade do Sol na volta', 'cerca de 230 km/s']] },
  'sagitario-a': { title: 'Sagitário A*', kind: 'Buraco negro no centro da Via Láctea', text: ['É o buraco negro que fica no centro da nossa galáxia. Foi achado pelo movimento das estrelas que giram depressa em torno de um ponto que quase não brilha, trabalho que ganhou o Nobel de 2020. A primeira imagem dele saiu em 2022.'],
    facts: [['Massa', 'cerca de 4,3 milhões de sóis'], ['Distância', 'cerca de 26,7 mil anos-luz']] },
  andromeda: { title: 'Andrômeda', kind: 'Galáxia espiral, M31', text: ['É a grande galáxia mais próxima e o objeto mais distante que se vê a olho nu com facilidade: a luz que chega hoje saiu de lá há 2,5 milhões de anos.', 'Ela vem na nossa direção. Durante muito tempo se deu a colisão como certa; um estudo de 2025 calcula perto de 50% de chance nos próximos 10 bilhões de anos.'],
    facts: [['Distância', 'cerca de 2,5 milhões de anos-luz'], ['Aproximação', 'cerca de 110 km/s']] },
  magalhaes: { title: 'Nuvens de Magalhães', kind: 'Duas galáxias pequenas, vizinhas da nossa', text: ['São duas galáxias satélites da Via Láctea, visíveis a olho nu no hemisfério sul, como duas manchas claras. Na Grande Nuvem explodiu, em 1987, a supernova mais próxima vista desde a invenção do telescópio.'],
    facts: [['Grande Nuvem', 'cerca de 160 mil anos-luz'], ['Pequena Nuvem', 'cerca de 200 mil anos-luz']] },
  triangulo: { title: 'Galáxia do Triângulo', kind: 'Galáxia espiral, M33', text: ['É a terceira maior galáxia do nosso grupo, depois de Andrômeda e da Via Láctea. Tem muito menos estrelas que a nossa, mas uma das maiores regiões de nascimento de estrelas da vizinhança, a NGC 604.'],
    facts: [['Distância', 'cerca de 2,7 milhões de anos-luz'], ['Estrelas', 'cerca de 40 bilhões']] },
};
const REGIME_TEXT = {
  atmosferico: 'É o regime para voar dentro do ar e perto do solo. O avião comercial faz cerca de 250 m/s; o som, 340 m/s ao nível do mar.',
  orbital: 'É o regime das naves reais. A Estação Espacial gira em torno da Terra a 7,7 km/s, e para escapar da Terra são precisos 11,2 km/s a partir do solo.',
  planetario: 'Serve para ir de um planeta a outro. Já é muito mais que qualquer nave real: a mais rápida, a Parker Solar Probe, chegou a 192 km/s perto do Sol, puxada pela gravidade dele.',
  relativistico: 'Chega perto da velocidade da luz, sem alcançá-la. Aqui o relógio de bordo anda mais devagar que o de fora, e as estrelas parecem se juntar à frente da nave: os dois efeitos são física real.',
};
const HOLE_NOTE = 'Ficção: nenhum buraco de minhoca foi observado até hoje.';

export class Summaries {
  /** @param {{system, flight, navigation, clock, launching:()=>boolean}} ship */
  constructor(ship) { this.ship = ship; }

  /** Assuntos da situação, do mais importante ao menos. @returns {string[]} */
  situation() {
    const { system, flight, navigation, clock } = this.ship, t = clock.t, out = [], frame = this.idOf(flight.frameId), speed = this.#speedTopic();
    if (flight.transit) {
      out.push('buraco:travessia', this.idOf(system.place(flight.transit.to).anchor));
      if (system.place(flight.transit.to).gate) out.push(`buraco:${flight.transit.to}`);
    } else {
      const here = flight.universal(t), near = system.wormholes.find((w) => here.distanceTo(system.wormholePosition(w.id, t)) < 60 * w.radius);
      if (near) out.push(`buraco:${near.id}`);
      if (speed === 'velocidade:dobra' || speed === 'velocidade:relativistico') out.push(speed);
      // Longe de qualquer estrela, a situação é a galáxia.
      if (here.distanceTo(system.state(system.star.id, t).position) > 0.1 * LY) out.push('galaxia:via-lactea');
      out.push(frame);
    }
    out.push(speed);
    if (navigation.targetId) { const p = system.place(navigation.targetId); out.push(p.twin ? `buraco:${p.id}` : this.idOf(p.id)); }
    if (system.active !== 'sol') out.push(`sistema:${system.active}`);
    out.push('buraco:geral', 'galaxia:via-lactea');
    return [...new Set(out)];
  }
  #speedTopic() {
    const { flight, clock } = this.ship;
    if (flight.transit) return 'velocidade:luz';
    if (flight.warp) return 'velocidade:dobra';
    const v = Math.hypot(...flight.velocityRelativeTo(flight.frameId, clock.t));
    return `velocidade:${v > 0.02 * C ? 'relativistico' : v > 30_000 ? 'planetario' : v > 1_500 ? 'orbital' : 'atmosferico'}`;
  }
  /** Assunto de um astro ou boca. Estrela de outro sistema abre o resumo do sistema dela. */
  idOf(id) { const b = STAR_BODY_BY_ID[id]; return b?.kind === 'estrela' ? `sistema:${b.system}` : this.ship.system.holes[id] ? `buraco:${id}` : `astro:${id}`; }

  /** Lista de um grupo: [título da seção, ids]. O sistema em que a nave está vem primeiro. */
  group(name) {
    const { system } = this.ship, stars = [...STAR_SYSTEMS].sort((a, b) => (b.id === system.active) - (a.id === system.active));
    if (name === 'estrelas') return [['', ['astro:sun', ...STAR_SYSTEMS.map((s) => `sistema:${s.id}`)]]];
    if (name === 'planetas') {
      const solar = ['Sistema Solar', BODIES.filter((b) => b.id !== 'sun').map((b) => `astro:${b.id}`)], other = stars.filter((s) => s.planets).map((s) => [s.name, s.bodies.filter((b) => b.kind !== 'estrela').map((b) => `astro:${b.id}`)]);
      return SYSTEM_BY_ID[system.active]?.planets ? [other[0], solar, ...other.slice(1)] : [solar, ...other];
    }
    if (name === 'galaxias') return [['', Object.keys(GALAXIES).map((id) => `galaxia:${id}`)]];
    if (name === 'buracos') return [['', ['buraco:geral', 'buraco:travessia']], [`Perto daqui: ${system.systemName(system.active)}`, system.wormholes.map((w) => `buraco:${w.id}`)]];
    return [['', ['velocidade:comparar', 'velocidade:luz', ...REGIMES.map((r) => `velocidade:${r.id}`), 'velocidade:dobra']]];
  }

  /** @returns {{id, group, title, kind, text:string[], facts:string[][], note?:string, links:string[], target?:string, gate?:string}} */
  topic(id) {
    const i = id.indexOf(':'), kind = id.slice(0, i), key = id.slice(i + 1);
    const base = { astro: () => this.#body(key), sistema: () => this.#system(key), galaxia: () => this.#galaxy(key), buraco: () => this.#hole(key), velocidade: () => this.#speed(key) }[kind]?.();
    if (!base) throw new Error(`Resumo desconhecido: ${id}`);
    return { id, links: [], facts: [], ...base };
  }

  #distance(p) {
    const { system, flight, clock } = this.ship, t = clock.t;
    return Math.max(0, flight.universal(t).distanceTo(p.twin ? system.wormholePosition(p.id, t) : system.state(p.id, t).position) - p.radius);
  }
  #body(id) {
    const { system, flight, clock, navigation } = this.ship, b = system.body(id), home = system.systemOf(id), here = home === system.active, near = id === flight.frameId, d = near ? Math.max(0, flight.altitude(clock.t)) : this.#distance(b), solid = !['gas', 'nuvens'].includes(b.look) && b.kind !== 'estrela';
    const facts = [[near ? 'Altitude da nave' : 'Distância da nave', here ? formatDistance(d) : lightYears(d)], ...(d > 0.1 * C ? [['A luz leva', formatDuration(d / C)]] : []), ['Diâmetro', id === 'earth' ? formatDistance(2 * b.radius) : `${formatDistance(2 * b.radius)}, ${nf((2 * b.radius) / (2 * EARTH.radius), b.radius < 0.1 * EARTH.radius ? 3 : 2)} da Terra`],
      [solid ? 'Gravidade no solo' : 'Gravidade na camada visível', `${nf(b.gm / b.radius ** 2, b.gm / b.radius ** 2 < 0.1 ? 4 : 2)} m/s²`], ['Velocidade de escape', formatSpeed(Math.sqrt((2 * b.gm) / b.radius))]];
    const days = b.orbit?.period ?? YEAR_DAYS[id] ?? (id === 'moon' ? 27.32 : MOONS.bodies[id] ? 360 / Math.abs(MOONS.bodies[id].n) : null);
    if (days && !b.measured) facts.push(['Uma volta', formatDuration(days * DAY)]);
    if (id === 'earth') facts.splice(4, 0, ['Idade', 'cerca de 4,5 bilhões de anos']);
    const kids = system.bodies.filter((x) => x.parent === id && id !== 'sun').map((x) => `astro:${x.id}`), kind = b.kind[0].toUpperCase() + b.kind.slice(1), common = { group: b.kind === 'estrela' ? 'estrelas' : 'planetas', title: b.name, kind, facts, target: here && !near && navigation.targetId !== id ? id : null, gate: here ? null : home };
    if (!b.system) return { ...common, text: [FACTS[id]], note: b.surface ? `Imagem no jogo: ${b.surface[0].toLowerCase()}${b.surface.slice(1)}.` : `${CATEGORY_LABEL[b.category]}.`, links: b.parent ? [`astro:${b.parent}`, ...kids] : ['galaxia:via-lactea'] };
    const m = b.measured, s = SYSTEM_BY_ID[home], size = m.radius < 1.7 ? 'provavelmente rochoso' : m.radius < 3.5 ? 'maior que a Terra e menor que Netuno, de um tipo que não existe no Sistema Solar' : m.radius < 7 ? 'do porte de Netuno' : 'um gigante de gás';
    return { ...common, text: [`É um planeta ${size}, no sistema ${s.name}, a ${lightYears(s.distance)} do Sol.`, `${describe(b).join('. ')}.`, s.intro], note: `${b.surface}. Massa, tamanho e órbita vêm do catálogo da NASA.`, links: [`sistema:${home}`] };
  }
  #system(id) {
    const { system } = this.ship, s = SYSTEM_BY_ID[id]; if (!s) throw new Error(`Sistema desconhecido: ${id}`);
    const stars = s.bodies.filter((b) => b.kind === 'estrela'), here = system.active === id, d = system.systemDistance(system.active, id);
    return { group: 'estrelas', title: s.name, kind: stars.length > 1 ? 'Par de estrelas' : 'Estrela', text: [s.intro, ...stars.filter((b) => b.fact).map((b) => (stars.length > 1 ? `${b.name}: ${b.fact[0].toLowerCase()}${b.fact.slice(1)}` : b.fact))],
      facts: [['Distância do Sol', lightYears(s.distance)], ...(here ? [] : [['Travessia a partir daqui', `${Math.round(crossingSeconds(d))} segundos`]]),
        ...stars.flatMap((b) => { const many = stars.length > 1, n = (k) => (many ? `${b.name}: ${k}` : k[0].toUpperCase() + k.slice(1)); return [[n('temperatura'), `${nf(b.temperature, 0)} K`], [n('luz'), `${nf(b.luminosity, b.luminosity < 0.01 ? 5 : b.luminosity < 10 ? 2 : 0)} da do Sol`], [n('raio'), `${nf(b.radius / 695_700e3, b.radius < 7e7 ? 4 : b.radius < 7e9 ? 2 : 0)} do solar`]]; }), ['Planetas confirmados', String(s.planets || 'nenhum')]],
      target: here ? stars[0].id : null, gate: here ? null : id, links: [...s.bodies.filter((b) => b.kind !== 'estrela').map((b) => `astro:${b.id}`), 'galaxia:via-lactea'] };
  }
  #galaxy(id) {
    const g = GALAXIES[id]; if (!g) throw new Error(`Galáxia desconhecida: ${id}`);
    return { group: 'galaxias', ...g, note: id === 'via-lactea' ? 'Valores arredondados: de dentro, medir a galáxia inteira é difícil.' : 'Ainda não dá para ir até lá no jogo.', links: Object.keys(GALAXIES).filter((k) => k !== id).map((k) => `galaxia:${k}`) };
  }
  #hole(id) {
    const { system, flight } = this.ship;
    if (id === 'geral') return { group: 'buracos', title: 'O que é um buraco de minhoca', kind: 'Ideia teórica, usada no jogo como ficção', text: ['Seria um atalho no espaço: duas bocas distantes ligadas por um túnel curto. A ideia sai das equações de Einstein. Ele e Nathan Rosen descreveram uma versão em 1935, que se fecharia antes de alguém passar.', 'Em 1988, Michael Morris e Kip Thorne mostraram o que seria preciso para atravessar um: algo com energia negativa segurando o túnel aberto. Ninguém sabe se isso pode existir na quantidade necessária.'], note: HOLE_NOTE, links: ['buraco:travessia', ...system.wormholes.map((w) => `buraco:${w.id}`)] };
    if (id === 'travessia') {
      const T = flight.transit, near = STAR_SYSTEMS.filter((s) => s.id !== system.active).map((s) => [s, system.systemDistance(system.active, s.id)]).sort((a, b) => a[1] - b[1]);
      return { group: 'buracos', title: 'A travessia', kind: 'Regra do jogo', text: ['Dentro do túnel a nave se guia sozinha. O tempo depende da distância entre as bocas: no mínimo 15 segundos e no máximo 1 minuto, que é o tempo para sair da galáxia.'],
        facts: [...(T ? [['Saída em', `${Math.max(1, Math.ceil(T.duration - T.t))} segundos`], ['Duração desta travessia', `${Math.round(T.duration)} segundos`]] : []), ...[0, 4, 9, near.length - 1].map((i) => [near[i][0].name, `${lightYears(near[i][1])}, ${Math.round(crossingSeconds(near[i][1]))} segundos`]), ['Fora da galáxia', '60 segundos']], note: HOLE_NOTE, links: ['buraco:geral', 'velocidade:luz'] };
    }
    const w = system.holes[id]; if (!w) throw new Error(`Buraco de minhoca desconhecido: ${id}`);
    const exit = system.place(w.twin), here = system.wormholes.includes(w), far = system.systemDistance(system.systemOf(w.anchor), system.systemOf(exit.anchor));
    return { group: 'buracos', title: w.name, kind: CATEGORY_LABEL[w.category], text: [w.gate ? 'É a boca estelar deste sistema, o único caminho até outras estrelas. Você escolhe aonde ela leva na lista Estrelas.' : 'Liga dois pontos do Sistema Solar. Entrar por uma boca é sair pela outra.', 'Para usar, voe para dentro da esfera.'],
      facts: [['Fica perto de', system.body(w.anchor).name], ['Sai perto de', system.body(exit.anchor).name], ...(far ? [['Distância que ele encurta', lightYears(far)]] : []), ['Travessia', `${Math.round(system.crossingTime(w))} segundos`], ['Largura da boca', formatDistance(2 * w.radius)], ...(here ? [['Distância da nave', formatDistance(this.#distance(w))]] : [])],
      note: HOLE_NOTE, target: here ? id : null, links: ['buraco:geral', 'buraco:travessia', this.idOf(exit.anchor)] };
  }
  #speed(id) {
    const { flight, clock } = this.ship, v = flight.warp ? flight.warp.speed : flight.transit ? 0 : Math.hypot(...flight.velocityRelativeTo(flight.frameId, clock.t));
    const now = flight.transit ? ['Agora', 'dentro do túnel, sem velocidade definida'] : ['Sua velocidade agora', formatSpeed(v)], all = ['velocidade:comparar', 'velocidade:luz', ...REGIMES.map((r) => `velocidade:${r.id}`), 'velocidade:dobra'].filter((k) => k !== `velocidade:${id}`);
    const make = (title, kind, text, facts, note) => ({ group: 'velocidades', title, kind, text, facts: [now, ...facts], note, links: all }), moon = 384_400e3;
    if (id === 'comparar') return make('Velocidades comparadas', 'Do som à luz', ['As velocidades do espaço são difíceis de imaginar. Esta lista vai da mais lenta à mais rápida.'],
      [['Avião comercial', 'cerca de 250 m/s'], ['Som no ar', '340 m/s'], ['Estação Espacial', '7,7 km/s'], ['Voyager 1, saindo do Sistema Solar', '17 km/s'], ['Terra em volta do Sol', '29,8 km/s'], ['Parker Solar Probe, recorde', '192 km/s'], ['Sol em volta da galáxia', 'cerca de 230 km/s'], ['Luz', '299.792 km/s'], ['Dobra desta nave (ficção)', `${nf(WARP_SPEED / C, 0)} vezes a luz`]]);
    if (id === 'luz') return make('A velocidade da luz', 'Limite da natureza', ['Nada que carregue matéria ou informação passa da luz no vácuo. Quanto mais perto dela, mais energia custa cada pequeno ganho, e nenhuma energia basta para alcançá-la.', 'Como a luz demora a chegar, olhar longe é olhar para o passado: vemos Alfa Centauri como era há mais de quatro anos.'],
      [['Valor exato', '299.792,458 km/s'], ['Da Terra à Lua', formatDuration(moon / C)], ['Do Sol à Terra', formatDuration(AU / C)], ['Do Sol a Netuno', formatDuration((30.07 * AU) / C)], ['Do Sol a Proxima Centauri', `${nf(SYSTEM_BY_ID.proxima.distance / LY, 1)} anos`]]);
    if (id === 'dobra') return make('Dobra 5× luz', 'Motor fictício', ['Desloca a nave junto com o espaço ao redor, a cinco vezes a velocidade da luz. A ideia lembra a métrica que Miguel Alcubierre propôs em 1994, mas ninguém sabe construir algo assim, e ela pediria energia negativa.', 'Mesmo a essa velocidade, Proxima Centauri ficaria a uns dez meses. Por isso as estrelas só se alcançam pela boca estelar.'],
      [['Da Terra à Lua', formatDuration(moon / WARP_SPEED)], ['Do Sol a Netuno', formatDuration((30.07 * AU) / WARP_SPEED)]], 'Ficção: nada conhecido viaja mais rápido que a luz.');
    const r = REGIMES.find((x) => x.id === id); if (!r) throw new Error(`Velocidade desconhecida: ${id}`);
    const g = flight.gamma();
    return make(`Regime ${r.name}`, 'Velocidade da nave', [REGIME_TEXT[id]], [['Máxima deste regime', formatSpeed(r.vmax)], ['Da Terra à Lua, sem frear', formatDuration(moon / r.vmax)], ...(id === 'relativistico' ? [['1 hora a bordo equivale, lá fora, a', formatDuration(3600 * g)]] : [])], 'A propulsão da nave é ficção; a física do movimento é a real.');
  }
  /** Procura um assunto pelo nome, já sem acentos. */
  find(q, plain) {
    const extra = { 'galaxia:via-lactea': 'galaxia', 'galaxia:sagitario-a': 'buraco negro', 'buraco:geral': 'minhoca', 'velocidade:luz': 'velocidade da luz', 'velocidade:dobra': 'dobra', 'velocidade:comparar': 'velocidade' };
    const names = [...Object.entries(GALAXIES).map(([id, g]) => [plain(g.title), `galaxia:${id}`]), ...Object.entries(extra).map(([id, n]) => [n, id])].sort((a, b) => b[0].length - a[0].length);
    return names.find(([n]) => q.includes(n))?.[1] ?? null;
  }
}
