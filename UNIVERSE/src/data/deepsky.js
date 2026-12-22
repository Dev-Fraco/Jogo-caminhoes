/**
 * Céu profundo: fotos do Hubble e do James Webb no lugar verdadeiro do céu. Posição, tamanho, orientação e crédito vêm das páginas oficiais
 * (deepsky.json, gerado por tools/build-sky.py). No céu elas são minúsculas: o jogo as amplia, e diz quanto.
 */
import { DEG } from '../core/constants.js';
import DATA from './deepsky.json' with { type: 'json' };

const T = {
  orion: ['Nebulosa de Órion', 'nebulosa', 1350, 'O berçário de estrelas mais próximo. Quase tudo que brilha é gás aceso por quatro estrelas jovens no centro.', 'orion'],
  carina: ['Nebulosa de Carina', 'nebulosa', 7500, 'Uma das maiores regiões de nascimento de estrelas da galáxia, moldada pelo vento de estrelas gigantes.', 'carina'],
  penhascos: ['Penhascos Cósmicos', 'nebulosa', 7600, 'Uma das primeiras fotos do Webb: a borda de uma bolha aberta por estrelas jovens. Os "picos" têm uns 7 anos-luz.', 'carina'],
  pilares: ['Pilares da Criação, pelo Hubble', 'nebulosa', 6500, 'Colunas de gás e poeira com cerca de 5 anos-luz de altura, onde nascem estrelas.', 'aguia'],
  pilareswebb: ['Pilares da Criação, pelo Webb', 'nebulosa', 6500, 'Os mesmos pilares em infravermelho: a poeira fica quase transparente e aparecem as estrelas escondidas.', 'aguia'],
  aguia: ['Espira da Águia', 'nebulosa', 7000, 'Uma torre de gás frio com 9,5 anos-luz de altura, perto dos Pilares da Criação.', 'aguia'],
  caranguejo: ['Nebulosa do Caranguejo', 'resto de supernova', 6500, 'Restos de uma estrela que explodiu no ano 1054.', 'caranguejo'],
  casa: ['Cassiopeia A', 'resto de supernova', 11000, 'Os restos de uma estrela que explodiu há cerca de 350 anos, vistos pelo Webb em infravermelho.'],
  veu: ['Nebulosa do Véu', 'resto de supernova', 2100, 'Um pedaço da onda de choque de uma estrela que explodiu há uns 10 mil anos.'],
  anel: ['Nebulosa do Anel', 'nebulosa planetária', 2570, 'Camadas de gás soltas por uma estrela parecida com o Sol no fim da vida.', 'anel'],
  anelsul: ['Nebulosa do Anel do Sul', 'nebulosa planetária', 2000, 'Uma das primeiras fotos do Webb. A estrela que morreu é a mais fraca das duas do centro.'],
  helix: ['Nebulosa da Hélice', 'nebulosa planetária', 650, 'Uma das mais próximas da Terra. Ocupa no céu quase o tamanho da Lua, mas é muito fraca.', 'helix'],
  olhogato: ['Nebulosa Olho de Gato', 'nebulosa planetária', 3300, 'A estrela soltou gás em pulsos, a cada 1.500 anos: daí os anéis, como uma cebola.'],
  borboleta: ['Nebulosa da Borboleta', 'nebulosa planetária', 3400, 'As asas são gás a mais de 20 mil graus, solto por uma das estrelas mais quentes da galáxia.'],
  bolha: ['Nebulosa da Bolha', 'nebulosa', 7100, 'Uma bolha de 7 anos-luz soprada pelo vento de uma única estrela.'],
  cabeca: ['Nebulosa Cabeça de Cavalo', 'nebulosa', 1300, 'Uma coluna de poeira escura, aqui em infravermelho.'],
  lagoa: ['Nebulosa da Lagoa', 'nebulosa', 4000, 'O coração de uma nuvem de 55 anos-luz, revirado pela estrela gigante Herschel 36.'],
  ultracampo: ['Nebulosa Cabeça de Macaco', 'nebulosa', 6400, 'Pilares de poeira esculpidos pela luz de estrelas recém-nascidas.'],
  rho: ['Rho Ophiuchi', 'nebulosa', 390, 'A região de nascimento de estrelas mais perto da Terra. Os jatos vermelhos saem de estrelas que ainda estão se formando.'],
  ngc1300: ['Eco de luz de V838 Monocerotis', 'eco de luz', 20000, 'Uma estrela brilhou de repente em 2002, e a luz foi iluminando a poeira em volta, camada por camada.'],
  tarantula: ['Nebulosa da Tarântula', 'nebulosa', 163000, 'A maior fábrica de estrelas da nossa vizinhança. Fica em outra galáxia, a Grande Nuvem de Magalhães.', 'tarantula'],
  ngc346: ['NGC 346', 'aglomerado e nebulosa', 200000, 'Estrelas nascendo na Pequena Nuvem de Magalhães, num gás parecido com o do universo jovem.'],
  andromeda: ['Andrômeda', 'galáxia', 2.5e6, 'A grande galáxia mais próxima: cerca de 1 trilhão de estrelas.', 'andromeda'],
  triangulo: ['Galáxia do Triângulo', 'galáxia', 2.73e6, 'A terceira maior galáxia da vizinhança. Nesta foto aparecem 25 milhões de estrelas separadas.', 'triangulo'],
  bode: ['Galáxia de Bode, M81', 'galáxia', 11.8e6, 'Uma espiral quase perfeita, com um buraco negro de 70 milhões de sóis no centro.'],
  charuto: ['Galáxia do Charuto, M82', 'galáxia', 12e6, 'Forma estrelas dez vezes mais depressa que a nossa. O gás vermelho é soprado para fora por elas.'],
  m83: ['Cata-vento do Sul, M83', 'galáxia', 15e6, 'Uma espiral barrada, como a Via Láctea. Já foram vistas seis supernovas nela.'],
  cata: ['Galáxia do Cata-vento, M101', 'galáxia', 21e6, 'Uma espiral quase duas vezes mais larga que a Via Láctea, vista de cima.'],
  rodamoinho: ['Galáxia do Rodamoinho, M51', 'galáxia', 27.7e6, 'Os braços são puxados pela galáxia pequena que passa ao lado.', 'rodamoinho'],
  sombrero: ['Galáxia do Sombrero, M104', 'galáxia', 31e6, 'Uma galáxia de miolo enorme, vista quase de lado, com uma faixa escura de poeira.', 'sombrero'],
  antenas: ['Galáxias Antenas', 'galáxias em colisão', 68e6, 'Duas galáxias se atravessando. O choque acende milhões de estrelas novas.', 'antenas'],
  quinteto: ['Quinteto de Stephan', 'grupo de galáxias', 290e6, 'Quatro destas galáxias dançam juntas e se chocam; a quinta, à esquerda, só está na frente.'],
  pinguim: ['Pinguim e o Ovo, Arp 142', 'galáxias em colisão', 326e6, 'A gravidade da galáxia redonda deformou a outra até parecer um pinguim.'],
  campowebb: ['Primeiro campo profundo do Webb', 'aglomerado de galáxias', 4.6e9, 'Quase todo ponto é uma galáxia. A luz de algumas saiu há mais de 13 bilhões de anos. O tamanho no céu é o de um grão de areia na ponta do braço.'],
};
const dir = (ra, dec) => [Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)];
/** @type {{key,name,kind,distance:number,text,system:string|null,direction:number[],size:number[],north:number,cell:number[],pixels:number[],credit,scope}[]} distância em anos-luz; size em graus; north = graus do norte para a esquerda */
export const DEEP_SKY = Object.freeze(Object.entries(T).filter(([k]) => DATA[k]).map(([key, [name, kind, distance, text, system = null]]) => {
  const d = DATA[key];
  return Object.freeze({ key, name, kind, distance, text, system, direction: Object.freeze(dir(d.ra, d.dec)), size: Object.freeze([d.size[0] / 60, d.size[1] / 60]), north: d.north, cell: d.cell, pixels: d.pixels, credit: d.credit, scope: d.id.startsWith('weic') ? 'James Webb' : 'Hubble' });
}));
export const DEEP_BY_KEY = Object.freeze(Object.fromEntries(DEEP_SKY.map((d) => [d.key, d])));
/** Quanto a foto é ampliada no céu para ser vista a olho nu: o lado maior chega a `goal` graus. */
export const magnification = (d, goal = 4.5) => Math.max(1, goal / Math.max(...d.size));
