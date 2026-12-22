/**
 * Resumos: um texto curto por assunto (estrela, planeta, galáxia, buraco de minhoca, velocidade), escolhido pela situação da nave.
 * Lógica pura. Cada resumo diz o que é medido, o que é estimado e o que é ficção.
 * Fontes: as de facts.js e starSystems.js; galáxias: NASA, ESA, GRAVITY 2019, Sawala et al. 2025 (encontro com Andrômeda).
 */
import { AU, C, DAY, LY } from '../core/constants.js';
import { crossingSeconds } from '../travel/crossing.js';
import { REGIMES, WARP_FACTORS } from '../travel/regimes.js';
import { formatDistance, formatDuration, formatNumber as nf, formatLightYears, formatSpeed } from '../ui/format.js';
import { BODIES } from './bodies.js';
import { CATEGORY_LABEL, Category } from './categories.js';
import { describe } from './describe.js';
import { DEEP_BY_KEY, DEEP_SKY, magnification } from './deepsky.js';
import { DEPOT, STATION } from './places.js';
import { FACTS } from './facts.js';
import MOONS from './orbits.json' with { type: 'json' };
import { STAR_BODY_BY_ID, STAR_SYSTEMS, SYSTEM_BY_ID } from './starSystems.js';

export const GROUPS = Object.freeze([['missoes', 'Missões'], ['estrelas', 'Estrelas'], ['planetas', 'Planetas e luas'], ['negros', 'Buracos negros'], ['nebulosas', 'Nebulosas'], ['galaxias', 'Galáxias'], ['buracos', 'Buracos de minhoca'], ['velocidades', 'Velocidades']]);
const YEAR_DAYS = { mercury: 87.97, venus: 224.7, earth: 365.26, mars: 686.98, jupiter: 4332.6, saturn: 10759, uranus: 30685, neptune: 60190, pluto: 90560, ceres: 1680, vesta: 1326 };
const lightYears = formatLightYears;
const EARTH = BODIES.find((b) => b.id === 'earth');

const GALAXIES = {
  'via-lactea': { visit: 'vialactea', title: 'Via Láctea', kind: 'Nossa galáxia, uma espiral barrada', text: ['É a galáxia onde estamos. O Sol é uma entre 100 e 400 bilhões de estrelas, num disco achatado com uma barra no meio. A faixa clara que se vê no céu escuro é esse disco, visto de dentro.', 'Quase todas as estrelas que você pode visitar neste jogo ficam nela. A boca estelar também leva para fora, de onde se vê a galáxia inteira.'],
    facts: [['Tamanho do disco', 'cerca de 100 mil anos-luz'], ['Do Sol ao centro', 'cerca de 26,7 mil anos-luz'], ['Uma volta do Sol', 'cerca de 230 milhões de anos'], ['Velocidade do Sol na volta', 'cerca de 230 km/s']] },
  andromeda: { visit: 'andromeda', photo: 'andromeda', title: 'Andrômeda', kind: 'Galáxia espiral, M31', text: ['É a grande galáxia mais próxima e o objeto mais distante que se vê a olho nu com facilidade: a luz que chega hoje saiu de lá há 2,5 milhões de anos.', 'Ela vem na nossa direção. Durante muito tempo se deu a colisão como certa; um estudo de 2025 calcula perto de 50% de chance nos próximos 10 bilhões de anos.'],
    facts: [['Distância', 'cerca de 2,5 milhões de anos-luz'], ['Aproximação', 'cerca de 110 km/s']] },
  magalhaes: { visit: 'tarantula', title: 'Nuvens de Magalhães', kind: 'Duas galáxias pequenas, vizinhas da nossa', text: ['São duas galáxias satélites da Via Láctea, visíveis a olho nu no hemisfério sul, como duas manchas claras. Na Grande Nuvem explodiu, em 1987, a supernova mais próxima vista desde a invenção do telescópio.'],
    facts: [['Grande Nuvem', 'cerca de 160 mil anos-luz'], ['Pequena Nuvem', 'cerca de 200 mil anos-luz']] },
  triangulo: { visit: 'triangulo', photo: 'triangulo', title: 'Galáxia do Triângulo', kind: 'Galáxia espiral, M33', text: ['É a terceira maior galáxia do nosso grupo, depois de Andrômeda e da Via Láctea. Tem muito menos estrelas que a nossa, mas uma das maiores regiões de nascimento de estrelas da vizinhança, a NGC 604.'],
    facts: [['Distância', 'cerca de 2,7 milhões de anos-luz'], ['Estrelas', 'cerca de 40 bilhões']] },
};
const REGIME_TEXT = {
  atmosferico: 'É o regime para voar dentro do ar e perto do solo. O avião comercial faz cerca de 250 m/s; o som, 340 m/s ao nível do mar.',
  orbital: 'É o regime das naves reais. A Estação Espacial gira em torno da Terra a 7,7 km/s, e para escapar da Terra são precisos 11,2 km/s a partir do solo.',
  planetario: 'Serve para ir de um planeta a outro. Já é muito mais que qualquer nave real: a mais rápida, a Parker Solar Probe, chegou a 192 km/s perto do Sol, puxada pela gravidade dele.',
  relativistico: 'Chega perto da velocidade da luz, sem alcançá-la. Aqui o relógio de bordo anda mais devagar que o de fora, e as estrelas parecem se juntar à frente da nave: os dois efeitos são física real.',
};
const TYPE_GROUP = { estrela: 'estrelas', 'buraco negro': 'negros', nebulosa: 'nebulosas', galaxia: 'galaxias' }, photoGroup = (d) => (d.kind.startsWith('gal') || d.kind.includes('galáxias') ? 'galaxias' : 'nebulosas');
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
      if (SYSTEM_BY_ID[system.active] && SYSTEM_BY_ID[system.active].type !== 'estrela') out.push(`sistema:${system.active}`);
      const here = flight.universal(t), near = system.wormholes.find((w) => here.distanceTo(system.wormholePosition(w.id, t)) < 60 * w.radius);
      if (near) out.push(`buraco:${near.id}`);
      if (speed === 'velocidade:dobra' || speed === 'velocidade:relativistico') out.push(speed);
      // Longe de qualquer estrela, a situação é a galáxia.
      if (here.distanceTo(system.state(system.star.id, t).position) > 0.1 * LY) out.push('galaxia:via-lactea');
      if (flight.docked) out.push('missao:estacao');
      else if (flight.frameId === 'mars' && this.ship.mission && system.positionOf(DEPOT.id, t).distanceTo(here) < 2e4) out.push('missao:jezero');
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
  idOf(id) { const b = STAR_BODY_BY_ID[id]; return b?.shines ? `sistema:${b.system}` : this.ship.system.places[id] ? this.ship.system.places[id].summary : this.ship.system.holes[id] ? `buraco:${id}` : `astro:${id}`; }

  /** Lista de um grupo: [título da seção, ids]. O sistema em que a nave está vem primeiro. */
  group(name) {
    const { system } = this.ship, stars = [...STAR_SYSTEMS].sort((a, b) => (b.id === system.active) - (a.id === system.active));
    const of = (type) => STAR_SYSTEMS.filter((s) => s.type === type).map((s) => `sistema:${s.id}`), photos = DEEP_SKY.filter((d) => photoGroup(d) === name).map((d) => `foto:${d.key}`);
    if (name === 'missoes') return [['', ['missao:jezero', 'missao:estacao', 'missao:nave']]];
    if (name === 'estrelas') return [['', ['astro:sun', ...of('estrela')]]];
    if (name === 'negros') return [['', of('buraco negro')]];
    if (name === 'nebulosas') return [['Dá para visitar', of('nebulosa')], ['Fotos do Hubble e do James Webb', photos]];
    if (name === 'planetas') {
      const solar = ['Sistema Solar', BODIES.filter((b) => b.id !== 'sun').map((b) => `astro:${b.id}`)], other = stars.filter((s) => s.planets).map((s) => [s.name, s.bodies.filter((b) => !b.shines).map((b) => `astro:${b.id}`)]);
      return SYSTEM_BY_ID[system.active]?.planets ? [other[0], solar, ...other.slice(1)] : [solar, ...other];
    }
    if (name === 'galaxias') return [['', Object.keys(GALAXIES).map((id) => `galaxia:${id}`)], ['Dá para visitar', of('galaxia')], ['Fotos do Hubble e do James Webb', photos]];
    if (name === 'buracos') return [['', ['buraco:geral', 'buraco:travessia']], [`Perto daqui: ${system.systemName(system.active)}`, system.wormholes.map((w) => `buraco:${w.id}`)]];
    return [['', ['velocidade:comparar', 'velocidade:luz', ...REGIMES.map((r) => `velocidade:${r.id}`), 'velocidade:dobra']]];
  }

  /** @returns {{id, group, title, kind, text:string[], facts:string[][], note?:string, links:string[], target?:string, gate?:string}} */
  topic(id) {
    const i = id.indexOf(':'), kind = id.slice(0, i), key = id.slice(i + 1);
    const base = { missao: () => this.#mission(key), astro: () => this.#body(key), sistema: () => this.#system(key), galaxia: () => this.#galaxy(key), foto: () => this.#photo(key), buraco: () => this.#hole(key), velocidade: () => this.#speed(key) }[kind]?.();
    if (!base) throw new Error(`Resumo desconhecido: ${id}`);
    return { id, links: [], facts: [], ...base };
  }

  #distance(p) {
    const { system, flight, clock } = this.ship, t = clock.t;
    return Math.max(0, flight.universal(t).distanceTo(system.positionOf(p.id, t)) - p.radius);
  }
  #mission(id) {
    const { system, flight, mission, work, navigation } = this.ship, sol = system.active === 'sol', aim = (p) => (sol && navigation.targetId !== p.id && !flight.docked ? p.id : null);
    if (id === 'jezero') {
      const have = mission ? [...mission.tubes].map((i) => DEPOT.tubes[i].name) : [], stage = mission?.stage ?? 'tubos';
      return { group: 'missoes', title: 'Resgate em Jezero', kind: 'Missão em Marte, sem pousar',
        text: ['O robô Perseverance chegou à cratera Jezero, em Marte, em fevereiro de 2021. Entre dezembro de 2022 e janeiro de 2023 ele deixou dez tubos no chão, num lugar chamado Three Forks, como reserva para uma missão futura.',
          'Voe até o depósito, pare a nave e aperte o botão de ação: um drone desce, pega o tubo e volta. São dez. Depois, pairando sobre o robô, desça o cabo para içá-lo. No fim, entregue tudo na Estação Espacial.'],
        facts: [['Situação', { tubos: `${have.length} de ${DEPOT.tubes.length} tubos a bordo`, robo: 'Tubos a bordo; falta o robô', entregar: 'Tudo a bordo; falta entregar', concluida: 'Cumprida' }[stage]], ...(have.length ? [['A bordo', have.join(', ')]] : [])],
        note: 'Os tubos, os nomes e o que há neles são reais. A missão, o drone e o cabo são ficção, e o lugar é aproximado. O robô de verdade já saiu de lá: em 2026 ele explora a borda da cratera.',
        target: aim(stage === 'entregar' ? STATION : DEPOT), action: stage === 'concluida' ? ['Recomeçar a missão', 'command:mission-restart'] : null, links: ['astro:mars', 'missao:estacao'] };
    }
    if (id === 'estacao') return { group: 'missoes', title: STATION.name, kind: 'Laboratório em órbita da Terra', target: aim(STATION), links: ['astro:earth', 'missao:jezero'],
      text: ['É o maior objeto que a humanidade já montou no espaço: tem o tamanho de um campo de futebol e recebe tripulações sem parar desde novembro de 2000.', 'Para acoplar, chegue a menos de 3 km e aperte o botão de ação: a nave dá a volta e encosta sozinha. Dá para fazer à mão também: alinhe com os anéis de luz e encoste devagar, a menos de 1 m/s.'],
      facts: [['Altitude', 'cerca de 420 km'], ['Velocidade', '7,7 km/s'], ['Uma volta', '93 minutos'], ['Largura', '109 metros'], ['Situação', flight.docked ? 'Nave acoplada' : 'Nave solta']],
      note: 'Modelo da NASA. A altitude e a inclinação da órbita são reais; o ponto da órbita em que ela está agora é ilustrativo. A porta é a da frente do módulo Harmony.' };
    if (id === 'nave') {
      const due = work?.pending ?? [];
      return { group: 'missoes', title: 'Tarefas dentro da nave', kind: 'Manutenção, telescópio e amostras', links: ['missao:jezero', 'missao:estacao'],
        text: ['Levante da poltrona e ande até os aparelhos. O filtro de ar fica na parede do fundo da sala. O computador e o reator ficam no laboratório, junto com a tela do telescópio e a estante de amostras. Luz verde: em dia. Luz âmbar: precisa de você.', 'No reator, aperte quando o plasma ficar branco, três vezes. Enquanto ele espera, a dobra acelera pela metade. Nada disso põe a viagem em risco.'],
        facts: [['Esperando você', due.length ? due.map((j) => j.name).join(', ') : 'nada, tudo em dia'], ['Manutenções feitas', String(work?.done ?? 0)]], note: 'As fotos do telescópio são reais, do Hubble e do James Webb.' };
    }
    throw new Error(`Missão desconhecida: ${id}`);
  }
  #body(id) {
    const { system, flight, clock, navigation } = this.ship, b = system.body(id), home = system.systemOf(id), here = home === system.active, near = id === flight.frameId, d = near ? Math.max(0, flight.altitude(clock.t)) : this.#distance(b), solid = !['gas', 'nuvens'].includes(b.look) && !b.shines;
    const facts = [[near ? 'Altitude da nave' : 'Distância da nave', here ? formatDistance(d) : lightYears(d)], ...(d > 0.1 * C ? [['A luz leva', formatDuration(d / C)]] : []), ['Diâmetro', id === 'earth' ? formatDistance(2 * b.radius) : `${formatDistance(2 * b.radius)}, ${nf((2 * b.radius) / (2 * EARTH.radius), b.radius < 0.1 * EARTH.radius ? 3 : 2)} da Terra`],
      [solid ? 'Gravidade no solo' : 'Gravidade na camada visível', `${nf(b.gm / b.radius ** 2, b.gm / b.radius ** 2 < 0.1 ? 4 : 2)} m/s²`], ['Velocidade de escape', formatSpeed(Math.sqrt((2 * b.gm) / b.radius))]];
    const days = b.orbit?.period ?? YEAR_DAYS[id] ?? (id === 'moon' ? 27.32 : MOONS.bodies[id] ? 360 / Math.abs(MOONS.bodies[id].n) : null);
    if (days && !b.measured) facts.push(['Uma volta', formatDuration(days * DAY)]);
    if (id === 'earth') facts.splice(4, 0, ['Idade', 'cerca de 4,5 bilhões de anos']);
    const kids = system.bodies.filter((x) => x.parent === id && id !== 'sun').map((x) => `astro:${x.id}`), kind = b.kind[0].toUpperCase() + b.kind.slice(1), common = { group: b.hole ? 'negros' : b.shines ? 'estrelas' : 'planetas', title: b.name, kind, facts, target: here && !near && navigation.targetId !== id ? id : null, gate: here ? null : home };
    if (!b.system) return { ...common, text: [FACTS[id]], note: b.surface ? `Imagem no jogo: ${b.surface[0].toLowerCase()}${b.surface.slice(1)}.` : `${CATEGORY_LABEL[b.category]}.`, links: b.parent ? [`astro:${b.parent}`, ...kids] : ['galaxia:via-lactea'] };
    const m = b.measured, s = SYSTEM_BY_ID[home], size = m.radius < 1.7 ? 'provavelmente rochoso' : m.radius < 3.5 ? 'maior que a Terra e menor que Netuno, de um tipo que não existe no Sistema Solar' : m.radius < 7 ? 'do porte de Netuno' : 'um gigante de gás';
    return { ...common, text: [`É um planeta ${size}, no sistema ${s.name}, a ${lightYears(s.distance)} do Sol.`, `${describe(b).join('. ')}.`, s.intro], note: `${b.surface}. Massa, tamanho e órbita vêm do catálogo da NASA.`, links: [`sistema:${home}`] };
  }
  #system(id) {
    const { system } = this.ship, s = SYSTEM_BY_ID[id]; if (!s) throw new Error(`Sistema desconhecido: ${id}`);
    const stars = s.bodies.filter((b) => b.shines), here = system.active === id, d = system.systemDistance(system.active, id);
    const label = { 'buraco negro': 'Buraco negro', nebulosa: 'Nebulosa', galaxia: 'Galáxia' }[s.type] ?? (stars.length > 1 ? 'Par de estrelas' : 'Estrela'), note = s.type === 'buraco negro' ? 'A sombra e a luz curvada são calculadas pela relatividade geral. O disco de gás é ilustrativo.' : s.photo ? `A foto é real e foi tirada da Terra; aqui ela aparece ampliada, como se você estivesse bem mais perto. Crédito: ${DEEP_BY_KEY[s.photo].credit}.` : s.id === 'vialactea' ? 'A imagem da galáxia é uma reconstrução: ninguém a fotografou de fora.' : undefined;
    return { group: TYPE_GROUP[s.type], title: s.name, kind: label, note, image: s.photo ? `sky/${s.photo}.jpg` : null, text: [s.intro, ...stars.filter((b) => b.fact).map((b) => (stars.length > 1 ? `${b.name}: ${b.fact[0].toLowerCase()}${b.fact.slice(1)}` : b.fact))],
      facts: [['Distância do Sol', lightYears(s.distance)], ...(here ? [] : [['Travessia a partir daqui', `${Math.round(crossingSeconds(d))} segundos`]]),
        ...stars.filter((b) => b.hole).flatMap((b) => [[stars.length > 1 ? `${b.name}: massa` : 'Massa', `${b.mass >= 1e6 ? `${nf(b.mass / 1e6, b.mass < 1e8 ? 1 : 0)} milhões` : nf(b.mass, 1)} de sóis`], ['Largura do horizonte', formatDistance(2 * b.radius)]]),
        ...stars.filter((b) => !b.hole && b.category !== Category.PROCEDURAL).flatMap((b) => { const many = stars.length > 1, n = (k) => (many ? `${b.name}: ${k}` : k[0].toUpperCase() + k.slice(1)); return [[n('temperatura'), `${nf(b.temperature, 0)} K`], [n('luz'), `${nf(b.luminosity, b.luminosity < 0.01 ? 5 : b.luminosity < 10 ? 2 : 0)} da do Sol`], [n('raio'), `${nf(b.radius / 695_700e3, b.radius < 7e7 ? 4 : b.radius < 7e9 ? 2 : 0)} do solar`]]; }), ['Planetas confirmados', String(s.planets || 'nenhum')]],
      target: here ? stars[0].id : null, gate: here ? null : id, links: [...s.bodies.filter((b) => !b.shines).map((b) => `astro:${b.id}`), 'galaxia:via-lactea'] };
  }
  #galaxy(id) {
    const g = GALAXIES[id]; if (!g) throw new Error(`Galáxia desconhecida: ${id}`);
    return { group: 'galaxias', ...g, image: g.photo ? `sky/${g.photo}.jpg` : null, gate: this.ship.system.active === g.visit ? null : g.visit, note: id === 'via-lactea' ? 'Valores arredondados: de dentro, medir a galáxia inteira é difícil.' : `A boca estelar leva até lá em 1 minuto.${g.photo ? ` Foto: ${DEEP_BY_KEY[g.photo].credit}.` : ''}`, links: Object.keys(GALAXIES).filter((k) => k !== id).map((k) => `galaxia:${k}`) };
  }
  #photo(key) {
    const d = DEEP_BY_KEY[key]; if (!d) throw new Error(`Foto desconhecida: ${key}`);
    const arc = Math.max(...d.size) * 60, visit = d.system && d.system !== this.ship.system.active ? d.system : null;
    return { group: photoGroup(d), title: d.name, kind: `${d.kind[0].toUpperCase()}${d.kind.slice(1)}, foto do ${d.scope}`, image: `sky/${key}.jpg`, text: [d.text],
      facts: [['Distância', formatLightYears(d.distance * LY)], ['Tamanho no céu', `${nf(arc, arc < 10 ? 1 : 0)} minutos de arco (a Lua cheia tem 31)`], ['Ampliada no céu do jogo', `${nf(magnification(d), 0)} vezes`]],
      note: `Está no lugar certo do céu, mas ampliada: a olho nu seria um ponto ou uma mancha fraca. Crédito: ${d.credit}.`, gate: visit, links: d.system ? [`sistema:${d.system}`] : [] };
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
      [['Avião comercial', 'cerca de 250 m/s'], ['Som no ar', '340 m/s'], ['Estação Espacial', '7,7 km/s'], ['Voyager 1, saindo do Sistema Solar', '17 km/s'], ['Terra em volta do Sol', '29,8 km/s'], ['Parker Solar Probe, recorde', '192 km/s'], ['Sol em volta da galáxia', 'cerca de 230 km/s'], ['Luz', '299.792 km/s'], ['Dobra desta nave (ficção)', `${WARP_FACTORS.join(', ').replace(/, (\d+)$/, ' ou $1')} vezes a luz`]]);
    if (id === 'luz') return make('A velocidade da luz', 'Limite da natureza', ['Nada que carregue matéria ou informação passa da luz no vácuo. Quanto mais perto dela, mais energia custa cada pequeno ganho, e nenhuma energia basta para alcançá-la.', 'Como a luz demora a chegar, olhar longe é olhar para o passado: vemos Alfa Centauri como era há mais de quatro anos.'],
      [['Valor exato', '299.792,458 km/s'], ['Da Terra à Lua', formatDuration(moon / C)], ['Do Sol à Terra', formatDuration(AU / C)], ['Do Sol a Netuno', formatDuration((30.07 * AU) / C)], ['Do Sol a Proxima Centauri', `${nf(SYSTEM_BY_ID.proxima.distance / LY, 1)} anos`]]);
    if (id === 'dobra') return make('Dobra: mais rápido que a luz', 'Motor fictício', ['Desloca a nave junto com o espaço ao redor, a 5, 50 ou 500 vezes a velocidade da luz. A ideia lembra a métrica que Miguel Alcubierre propôs em 1994, mas ninguém sabe construir algo assim, e ela pediria energia negativa.', 'Mesmo assim o espaço é grande demais. A 500 vezes a luz, a estrela mais próxima fica a três dias, e Andrômeda, a cinco mil anos. Por isso as estrelas e as galáxias se alcançam pela boca estelar, em até 1 minuto.'],
      [...WARP_FACTORS.map((k) => [`Do Sol a Netuno, a ${k}×`, formatDuration((30.07 * AU) / (k * C))]), ...WARP_FACTORS.map((k) => [`A Proxima Centauri, a ${k}×`, formatDuration(SYSTEM_BY_ID.proxima.distance / (k * C))])], 'Ficção: nada conhecido viaja mais rápido que a luz.');
    const r = REGIMES.find((x) => x.id === id); if (!r) throw new Error(`Velocidade desconhecida: ${id}`);
    const g = flight.gamma();
    return make(`Regime ${r.name}`, 'Velocidade da nave', [REGIME_TEXT[id]], [['Máxima deste regime', formatSpeed(r.vmax)], ['Da Terra à Lua, sem frear', formatDuration(moon / r.vmax)], ...(id === 'relativistico' ? [['1 hora a bordo equivale, lá fora, a', formatDuration(3600 * g)]] : [])], 'A propulsão da nave é ficção; a física do movimento é a real.');
  }
  /** Procura um assunto pelo nome, já sem acentos. */
  find(q, plain) {
    const extra = { 'missao:jezero': 'missao', 'missao:nave': 'manutencao', 'galaxia:via-lactea': 'galaxia', 'sistema:sgra': 'buraco negro', 'buraco:geral': 'minhoca', 'velocidade:luz': 'velocidade da luz', 'velocidade:dobra': 'dobra', 'velocidade:comparar': 'velocidade' };
    const names = [...DEEP_SKY.map((d) => [plain(d.name), `foto:${d.key}`]), ...Object.entries(GALAXIES).map(([id, g]) => [plain(g.title), `galaxia:${id}`]), ...Object.entries(extra).map(([id, n]) => [n, id])].sort((a, b) => b[0].length - a[0].length);
    return names.find(([n]) => q.includes(n))?.[1] ?? null;
  }
}
