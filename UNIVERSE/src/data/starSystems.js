/**
 * Sistemas estelares visitáveis pelas bocas estelares. As estrelas e os planetas são reais; o que falta medir está dito em `surface` e em describe.
 *
 * Planetas e estrelas hospedeiras: NASA Exoplanet Archive (pscomppars), em exoplanets.json.
 * Alfa Centauri A e B: massas, raios, luminosidades, paralaxe e órbita de Akeson et al. 2021 (AJ 162, 14).
 * Sirius A e B: Bond et al. 2017 (ApJ 840, 70). Kepler-16 A e B: Doyle et al. 2011 (Science 333, 1602). Betelgeuse: Joyce et al. 2020 (ApJ 902, 63).
 * Semieixo dos planetas: da 3ª lei de Kepler com o período medido e a massa da estrela (em HR 8799, o contrário).
 * V absoluta: da magnitude aparente e da distância, sem extinção.
 *
 * Suposições, por não haver medida: longitude do nó, fase orbital e rotação de todos os exoplanetas; inclinação de 90° quando só se conhece a massa mínima.
 * O movimento próprio das estrelas é ignorado.
 *
 * Também são destinos os buracos negros, as nebulosas e as galáxias (deepSystems.js). Neles `type` diz o que são e `photo` é a foto do Hubble ou do Webb que enche o céu.
 */
import { AU, DEG, PC } from '../core/constants.js';
import { GALACTIC_CENTER_FROM_SUN } from '../core/astroFrames.js';
import { normalize, scale, sub } from '../core/vec3.js';
import { Category } from './categories.js';
import DATA from './exoplanets.json' with { type: 'json' };
import { DEEP_SYSTEMS } from './deepSystems.js';

const km = 1e3, GM_SUN = 1.32712440041279419e20, R_SUN = 695_700 * km, GM_EARTH = 3.986004355e14, R_EARTH = 6371 * km;
/** Número estável em [0,1) a partir de um texto: mesmas suposições em toda partida. */
export function seeded(text) { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const LOOKS = {
  lava: 'rocha quente o bastante para derreter', rocha: 'rocha nua', gelo: 'rocha e gelo', nevoa: 'névoa espessa', gigante: 'faixas de nuvens',
};
const lookOf = (radius, temp) => (radius < 2 && temp > 1500 ? 'lava' : radius > 6 ? 'gigante' : radius > 1.75 ? 'nevoa' : temp > 1100 ? 'lava' : temp < 220 ? 'gelo' : 'rocha');

function star(system, s, i) {
  if (s.hole) {
    const radius = 2 * s.mass * GM_SUN / (299_792_458 ** 2);      // horizonte de Schwarzschild
    return Object.freeze({ id: `${system.id}-${s.key ?? 'a'}`, name: s.name, kind: 'buraco negro', shines: true, hole: Object.freeze({ disc: s.disc ?? 0, spin: s.spin ?? 0.4 }), system: system.id, parent: i ? `${system.id}-${system.stars[0].key ?? 'a'}` : null, gm: s.mass * GM_SUN, mass: s.mass,
      radius, albedo: 0, detail: 'esfera', floor: 11 * radius, keep: 14, temperature: s.teff ?? 6000, luminosity: s.lum ?? 1e-6, absoluteV: 30, category: Category.INCOMPLETE, surface: 'Imagem calculada pela curvatura da luz; o disco de gás é ilustrativo', fact: s.fact ?? '' });
  }
  return Object.freeze({ id: `${system.id}-${s.key ?? 'a'}`, name: s.name, kind: 'estrela', shines: true, pulsar: s.pulsar ?? 0, system: system.id, parent: i ? `${system.id}-${system.stars[0].key ?? 'a'}` : null, gm: s.mass * GM_SUN, radius: s.radius * R_SUN, albedo: 0, detail: 'esfera',
    floor: 0.5 * s.radius * R_SUN, temperature: s.teff, luminosity: s.lum, absoluteV: s.V - 5 * Math.log10(system.distance / 10), category: s.invented ? Category.PROCEDURAL : Category.CONFIRMED,
    surface: s.invented ? 'Estrela inventada, só para servir de ponto de observação' : 'Cor pela temperatura medida; granulação procedural', fact: s.fact ?? '' });
}
function planet(system, row) {
  const [, label, P, published, mass, radius, e, incl, temp, massKind, radiusGuess, year, method] = row, letter = label.at(-1), name = `${system.planetName ?? system.name} ${letter}`, look = lookOf(radius, temp);
  // O catálogo junta estudos diferentes. A 3ª lei de Kepler amarra período, semieixo e massa: vale o período, o mais bem medido; nas órbitas de séculos, só o semieixo.
  const total = system.stars.length > 1 && system.stars[1].tight ? system.stars[0].mass + system.stars[1].mass : system.stars[0].mass, wide = published > 10;
  const period = wide ? 365.25636 * Math.sqrt(published ** 3 / total) : P, a = wide ? published : Math.cbrt(total * (P / 365.25636) ** 2);
  return Object.freeze({ id: `${system.id}-p${letter}`, name, kind: 'exoplaneta', system: system.id, parent: `${system.id}-${system.stars[0].key ?? 'a'}`, gm: mass * GM_EARTH, radius: radius * R_EARTH,
    albedo: { lava: 0.1, rocha: 0.15, gelo: 0.45, nevoa: 0.4, gigante: 0.4 }[look], detail: 'esfera', category: Category.INCOMPLETE,
    floor: (radius > 1.75 ? 0.012 : 0.008) * radius * R_EARTH, look: look === 'gigante' || look === 'nevoa' ? 'gas' : 'rochoso', haze: look === 'gigante' || look === 'nevoa' ? { color: [0.8, 0.85, 0.95], scale: 0.002 } : undefined,
    procedural: Object.freeze({ look, temp, seed: seeded(label) }), measured: Object.freeze({ mass, radius, massKind, radiusGuess, year, method, period, temp, a, inclined: incl !== null }),
    surface: `Aparência inventada (${LOOKS[look]}): ninguém viu este planeta de perto`,
    orbit: Object.freeze({ a: a * AU, e, period, i: (incl ?? 90) * DEG, node: seeded(system.id) * 2 * Math.PI, peri: seeded(`${label}w`) * 2 * Math.PI, epoch: seeded(`${label}m`) * period, barycentric: system.stars.length > 1 && !!system.stars[1].tight }) });
}

/** @param {{id,name,host?,stars:object[],gate:{at?:string,distance:number},hr?:number[],intro:string}} s gate.distance em UA */
function make(s) {
  const h = DATA.hosts[s.host], system = { ...s };
  if (h) {
    const [ra, dec, distance, mass, radius, teff, lum, V] = h;
    Object.assign(system, { ra, dec, distance }); system.stars = [{ name: s.starName ?? s.name, mass, radius, teff, lum, V, ...s.stars?.[0] }, ...(s.stars ?? []).slice(1)];
  }
  const { ra, dec } = system, c = Math.cos(dec * DEG), direction = Object.freeze([c * Math.cos(ra * DEG), c * Math.sin(ra * DEG), Math.sin(dec * DEG)]);
  const stars = system.stars.map((x, i) => star(system, x, i)), planets = DATA.planets.filter((r) => r[0] === s.host).map((r) => planet(system, r));
  const pair = system.stars[1]?.orbit;
  return Object.freeze({ id: s.id, name: s.name, type: s.type ?? 'estrela', photo: s.photo ?? null, outside: !!s.outside, crowd: s.crowd ?? '', wide: s.wide ?? 0, face: Object.freeze(s.face ? normalize(sub(GALACTIC_CENTER_FROM_SUN, scale(direction, system.distance * PC))) : direction), direction, distance: system.distance * PC, hr: Object.freeze(s.hr ?? []), intro: s.intro, bodies: Object.freeze([...stars, ...planets]), planets: planets.length,
    // Par de estrelas: elementos relativos (B em torno de A) e a fração da distância que cabe a cada uma, pelo baricentro.
    pair: pair && Object.freeze({ ...pair, a: pair.a * AU, i: pair.i * DEG, node: pair.node * DEG, peri: pair.peri * DEG, share: system.stars[1].mass / (system.stars[0].mass + system.stars[1].mass) }),
    gate: Object.freeze({ anchor: s.gate.at ? `${s.id}-${s.gate.at}` : stars[0].id, distance: s.gate.distance * AU }), first: s.first ? `${s.id}-${s.first}` : stars[0].id });
}
/** Dia J2000 de um ano juliano com fração. */
const year = (y) => (y - 2000) * 365.25;

export const STAR_SYSTEMS = Object.freeze([
  make({ id: 'proxima', name: 'Proxima Centauri', host: 'Proxima Cen', gate: { distance: 0.12 }, first: 'pb',
    intro: 'É a estrela mais próxima do Sol: uma anã vermelha com um oitavo da massa dele. O planeta b fica na zona em que água líquida seria possível, mas ninguém sabe se tem ar ou água, e a estrela solta erupções fortes.' }),
  make({ id: 'alfacen', name: 'Alfa Centauri', ra: 219.8739, dec: -60.8322, distance: 1.3319, hr: [5459, 5460], gate: { distance: 1.2 },
    stars: [{ key: 'a', name: 'Alfa Centauri A', mass: 1.0788, radius: 1.2175, lum: 1.5059, teff: 5804, V: 0.01, fact: 'Uma estrela quase igual ao Sol, um pouco maior e mais velha. Em 2025 o telescópio Webb viu um possível planeta em volta dela, ainda não confirmado; por isso ele não está aqui.' },
      { key: 'b', name: 'Alfa Centauri B', mass: 0.9092, radius: 0.8591, lum: 0.4981, teff: 5207, V: 1.33, fact: 'Um pouco menor e mais fria que o Sol. Gira com a A em torno do centro de massa comum a cada 80 anos.', orbit: { a: 23.3, e: 0.51947, i: 79.2430, node: 205.073, peri: 231.519, period: 79.762 * 365.25, epoch: year(1955.564) } }],
    intro: 'São duas estrelas parecidas com o Sol, que giram uma em torno da outra a cada 80 anos. Nenhum planeta foi confirmado aqui; há um candidato na estrela A.' }),
  make({ id: 'barnard', name: 'Estrela de Barnard', host: "Barnard's star", planetName: 'Barnard', gate: { distance: 0.1 }, first: 'pb',
    intro: 'É uma anã vermelha antiga, a estrela sozinha mais perto do Sol e a que mais depressa muda de lugar no céu. Tem quatro planetas menores que a Terra, confirmados em 2024 e 2025.' }),
  make({ id: 'sirius', name: 'Sirius', ra: 101.287155, dec: -16.716116, distance: 2.639, hr: [2491], gate: { distance: 2.5 },
    stars: [{ key: 'a', name: 'Sirius A', mass: 2.063, radius: 1.7144, lum: 24.74, teff: 9845, V: -1.46, fact: 'A estrela mais brilhante do nosso céu noturno: 25 vezes a luz do Sol e quase 10 mil graus.' },
      { key: 'b', name: 'Sirius B', mass: 1.018, radius: 0.008098, lum: 0.02448, teff: 25369, V: 8.44, fact: 'Uma anã branca: a massa do Sol num corpo menor que a Terra. É o núcleo que sobrou de uma estrela que morreu.', orbit: { a: 19.8, e: 0.59142, i: 136.336, node: 45.4, peri: 149.161, period: 50.1284 * 365.25, epoch: year(1994.5715) } }],
    intro: 'É a estrela mais brilhante do céu noturno da Terra. A companheira, Sirius B, é uma anã branca do tamanho do nosso planeta.' }),
  make({ id: 'epseri', name: 'Épsilon Eridani', host: 'eps Eri', hr: [1084], gate: { distance: 1 }, first: 'pb',
    intro: 'É uma estrela jovem, com menos de 1 bilhão de anos, cercada de anéis de poeira. O planeta b tem mais ou menos a massa de Júpiter e gira longe, a 3,5 vezes a distância da Terra ao Sol.' }),
  make({ id: 'tauceti', name: 'Tau Ceti', host: 'tau Cet', hr: [509], gate: { distance: 0.5 }, first: 'pg',
    intro: 'É a estrela sozinha parecida com o Sol mais próxima. Os planetas dela saem de sinais muito fracos, e parte dos astrônomos ainda duvida de alguns.' }),
  make({ id: 'trappist1', name: 'TRAPPIST-1', host: 'TRAPPIST-1', stars: [{ V: 18.8 }], gate: { distance: 0.1 }, first: 'pe',
    intro: 'São sete planetas rochosos apertados em volta de uma estrela pouco maior que Júpiter. Todos caberiam dentro da órbita de Mercúrio, e três ou quatro ficam onde água líquida seria possível.' }),
  make({ id: 'cancri55', name: '55 Cancri', host: '55 Cnc', starName: '55 Cancri A', hr: [3522], gate: { distance: 0.35 }, first: 'pe',
    intro: 'Tem cinco planetas. O mais interno, o 55 Cancri e, dá a volta em menos de 18 horas e é quente o bastante para derreter rocha.' }),
  make({ id: 'peg51', name: '51 Pegasi', host: '51 Peg', hr: [8729], gate: { distance: 0.25 }, first: 'pb',
    intro: 'Foi aqui que se achou, em 1995, o primeiro planeta em volta de uma estrela como o Sol: um gigante que completa a volta em pouco mais de quatro dias. A descoberta ganhou o Nobel de 2019.' }),
  make({ id: 'toi700', name: 'TOI-700', host: 'TOI-700', gate: { distance: 0.25 }, first: 'pd',
    intro: 'É uma anã vermelha calma com quatro planetas. Dois deles, d e e, têm quase o tamanho da Terra e ficam na zona em que água líquida seria possível.' }),
  make({ id: 'k218', name: 'K2-18', host: 'K2-18', gate: { distance: 0.22 }, first: 'pb',
    intro: 'O planeta b tem metano e gás carbônico na atmosfera, medidos pelo telescópio Webb. Falou-se em um possível sinal de vida, mas a análise é contestada e nada foi confirmado.' }),
  make({ id: 'hr8799', name: 'HR 8799', host: 'HR 8799', hr: [8799], gate: { distance: 13 }, first: 'pe',
    intro: 'É um dos poucos sistemas com planetas fotografados: quatro gigantes jovens, maiores que Júpiter e ainda quentes da formação. As órbitas são tão largas que levam de décadas a séculos.' }),
  make({ id: 'hd209458', name: 'HD 209458', host: 'HD 209458', gate: { distance: 0.25 }, first: 'pb',
    intro: 'O planeta b foi o primeiro visto passando na frente da sua estrela, em 1999, e o primeiro com atmosfera detectada. Ele está perdendo gás para o espaço.' }),
  make({ id: 'kepler16', name: 'Kepler-16', host: 'Kepler-16', planetName: 'Kepler-16', gate: { distance: 0.55 }, first: 'pb',
    stars: [{ key: 'a', name: 'Kepler-16 A' }, { key: 'b', name: 'Kepler-16 B', tight: true, mass: 0.20255, radius: 0.22623, lum: 0.0057, teff: 3311, V: 17.0, fact: 'A menor das duas estrelas. Dá a volta com a outra em 41 dias.', orbit: { a: 0.22431, e: 0.15944, i: 90.3401, node: seeded('kepler16') * 360, peri: 263.464, period: 41.079220, epoch: 0 } }],
    intro: 'Aqui um planeta gira em torno de duas estrelas ao mesmo tempo. Quem estivesse lá veria dois sóis no céu. É do tamanho de Saturno, então não tem onde pisar.' }),
  make({ id: 'betelgeuse', name: 'Betelgeuse', ra: 88.792939, dec: 7.407064, distance: 168.1, hr: [2061], gate: { distance: 14 },
    stars: [{ name: 'Betelgeuse', mass: 17.8, radius: 764, lum: 87_100, teff: 3600, V: 0.5, fact: 'Uma supergigante vermelha perto do fim da vida. No lugar do Sol, ela engoliria a órbita de Marte. Vai explodir como supernova, talvez em 100 mil anos.' }],
    intro: 'É uma supergigante vermelha: se estivesse no lugar do Sol, chegaria além da órbita de Marte. A distância e o tamanho ainda são incertos.' }),
  make({ id: 'kepler186', name: 'Kepler-186', host: 'Kepler-186', gate: { distance: 0.3 }, first: 'pf',
    intro: 'O planeta f foi o primeiro do tamanho da Terra achado na zona em que água líquida seria possível, em 2014.' }),
  ...DEEP_SYSTEMS.map(make),
  make({ id: 'kepler452', name: 'Kepler-452', host: 'Kepler-452', gate: { distance: 0.75 }, first: 'pb',
    intro: 'É uma estrela muito parecida com o Sol. O planeta b, se existir mesmo, leva 385 dias para dar a volta; parte dos astrônomos acha que o sinal pode ser ruído.' }),
]);
export const SYSTEM_BY_ID = Object.freeze(Object.fromEntries(STAR_SYSTEMS.map((s) => [s.id, s])));
export const STAR_BODIES = Object.freeze(STAR_SYSTEMS.flatMap((s) => s.bodies));
export const STAR_BODY_BY_ID = Object.freeze(Object.fromEntries(STAR_BODIES.map((b) => [b.id, b])));
