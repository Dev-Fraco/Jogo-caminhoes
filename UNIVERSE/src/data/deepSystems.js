/**
 * Buracos negros, nebulosas e galáxias que se alcançam pela boca estelar. Descrições no formato de starSystems.js (`make`).
 *
 * Buracos negros: Sgr A* e S2, GRAVITY 2019 e 2020; Cygnus X-1, Miller-Jones et al. 2021; Gaia BH1, El-Badry et al. 2023; M87*, EHT 2019.
 * Estrelas das nebulosas: Teta¹ Orionis C (GRAVITY 2018), Eta Carinae (Hillier et al. 2001), HD 168076 (Evans et al. 2005), pulsar do Caranguejo (ATNF),
 * R136a1 (Brands et al. 2022). Anãs brancas centrais: valores arredondados da literatura.
 *
 * `wide` = largura, em graus, da foto no céu de lá. A foto foi tirada da Terra: aqui ela aparece ampliada, como se vista de bem mais perto.
 * Nas galáxias, o ponto de observação é uma estrela inventada, do lado de cá da galáxia: as estrelas de lá não têm catálogo.
 */
const year = (y) => (y - 2000) * 365.25, post = (name) => [{ name: `Farol de ${name}`, mass: 1, radius: 1, teff: 5800, lum: 1, V: 20, invented: true, fact: 'Estrela inventada pelo jogo: serve só de ponto de observação.' }];

export const DEEP_SYSTEMS = Object.freeze([
  { id: 'gaiabh1', type: 'buraco negro', name: 'Gaia BH1', ra: 262.17121, dec: -0.58109, distance: 477, gate: { distance: 0.35, at: 'b' }, first: 'b', wide: 1,
    stars: [{ key: 'a', name: 'Companheira de Gaia BH1', mass: 0.93, radius: 0.99, lum: 1.06, teff: 5850, V: 13.77, fact: 'Uma estrela muito parecida com o Sol. Foi o balanço dela que denunciou o buraco negro invisível.' },
      { key: 'b', name: 'Gaia BH1', hole: true, mass: 9.62, disc: 0, fact: 'É o buraco negro mais perto da Terra que se conhece. Não engole gás, então não brilha: só se percebe pela luz que ele entorta.', orbit: { a: 1.40, e: 0.451, i: 126.6, node: 97.8, peri: 12.8, period: 185.59, epoch: 0 } }],
    intro: 'É o buraco negro mais perto da Terra que se conhece, a 1.560 anos-luz, achado em 2022 pelo satélite Gaia. Tem 9,6 vezes a massa do Sol espremida numa esfera de 57 km. Ele está quieto: não há disco de gás.' },
  { id: 'cygx1', type: 'buraco negro', name: 'Cygnus X-1', ra: 299.590315, dec: 35.201606, distance: 2220, gate: { distance: 0.5, at: 'b' }, first: 'b', wide: 1,
    stars: [{ key: 'a', name: 'HDE 226868', mass: 40.6, radius: 22.3, lum: 4.1e5, teff: 31100, V: 8.95, fact: 'Uma supergigante azul 40 vezes mais pesada que o Sol. O gás que ela solta alimenta o buraco negro ao lado.' },
      { key: 'b', name: 'Cygnus X-1', hole: true, mass: 21.2, disc: 1, teff: 6500, fact: 'Foi o primeiro objeto aceito como buraco negro. Puxa gás da estrela vizinha; o gás gira num disco e esquenta a milhões de graus.', orbit: { a: 0.244, e: 0.0189, i: 27.51, node: 0, peri: 306.6, period: 5.599829, epoch: 0 } }],
    intro: 'Foi o primeiro buraco negro aceito pela ciência. Stephen Hawking apostou que não era um, e perdeu. Gira com uma supergigante azul a cada cinco dias e meio, e arranca gás dela.' },
  { id: 'sgra', type: 'buraco negro', name: 'Sagitário A*', ra: 266.4168371, dec: -29.0078105, distance: 8178, crowd: 'centro', gate: { distance: 8 }, wide: 1,
    stars: [{ key: 'a', name: 'Sagitário A*', hole: true, mass: 4.297e6, disc: 0.55, teff: 2900, lum: 300, fact: 'O buraco negro do centro da Via Láctea: 4,3 milhões de massas do Sol. Caberia dentro da órbita de Mercúrio.' },
      { key: 'b', name: 'S2', mass: 13.6, radius: 5.53, lum: 1.5e4, teff: 25000, V: 11, fact: 'Dá a volta em Sagitário A* a cada 16 anos. Em 2018 passou por ele a 2,5% da velocidade da luz e confirmou uma previsão de Einstein.', orbit: { a: 1026, e: 0.88466, i: 134.18, node: 226.94, peri: 66.13, period: 16.0455 * 365.25, epoch: year(2018.379) } }],
    intro: 'É o centro da nossa galáxia: um buraco negro de 4,3 milhões de massas do Sol, cercado de estrelas que giram depressa. O disco brilhante daqui é ilustrativo; o verdadeiro é bem mais fraco. A primeira imagem dele saiu em 2022, e a descoberta, pelo movimento das estrelas em volta, ganhou o Nobel de 2020.' },
  { id: 'm87', type: 'buraco negro', name: 'M87*', ra: 187.7059308, dec: 12.3911233, distance: 16.8e6, outside: true, crowd: 'centro', gate: { distance: 2300 }, wide: 1,
    stars: [{ key: 'a', name: 'M87*', hole: true, mass: 6.5e9, disc: 0.8, teff: 2300, lum: 4e7, fact: 'O primeiro buraco negro fotografado, em 2019. O Sistema Solar inteiro caberia dentro dele.' }],
    intro: 'Foi o primeiro buraco negro fotografado, em 2019. Fica no centro de uma galáxia gigante, a 55 milhões de anos-luz, e tem 6,5 bilhões de massas do Sol: Netuno e Plutão girariam dentro dele.' },

  { id: 'orion', type: 'nebulosa', photo: 'orion', wide: 78, name: 'Nebulosa de Órion', ra: 83.818600, dec: -5.389681, distance: 410, hr: [1895], gate: { distance: 9 },
    stars: [{ name: 'Teta¹ Orionis C', mass: 33, radius: 10.6, lum: 2.04e5, teff: 39000, V: 5.13, fact: 'Uma estrela 200 mil vezes mais luminosa que o Sol. Quase toda a luz da nebulosa vem de gás aceso por ela.' }],
    intro: 'É o berçário de estrelas mais perto de nós. Dá para ver a olho nu, como uma mancha na espada de Órion. Aqui estão nascendo cerca de 700 estrelas, muitas com discos onde podem se formar planetas.' },
  { id: 'carina', type: 'nebulosa', photo: 'carina', wide: 95, name: 'Nebulosa de Carina', ra: 161.264775, dec: -59.684431, distance: 2300, hr: [4210], gate: { distance: 40 },
    stars: [{ name: 'Eta Carinae', mass: 100, radius: 240, lum: 5e6, teff: 15000, V: 4.5, fact: 'Uma das estrelas mais luminosas da galáxia. Em 1843 uma explosão fez dela a segunda mais brilhante do céu, e ela sobreviveu.' }],
    intro: 'Uma nuvem enorme onde nascem estrelas gigantes. Aqui fica Eta Carinae, que quase explodiu em 1843 e pode virar supernova a qualquer momento, na conta dos astrônomos: amanhã ou em 100 mil anos.' },
  { id: 'aguia', type: 'nebulosa', photo: 'pilares', wide: 70, name: 'Pilares da Criação', ra: 274.652500, dec: -13.801111, distance: 1740, gate: { distance: 9 },
    stars: [{ name: 'HD 168076', mass: 60, radius: 16, lum: 6e5, teff: 43000, V: 8.18, fact: 'A estrela mais brilhante do aglomerado que esculpe os Pilares da Criação com a luz dela.' }],
    intro: 'São colunas de gás e poeira com cerca de 5 anos-luz de altura, na Nebulosa da Águia. A luz das estrelas jovens as desgasta aos poucos, enquanto outras estrelas nascem dentro delas.' },
  { id: 'caranguejo', type: 'nebulosa', photo: 'caranguejo', wide: 75, name: 'Nebulosa do Caranguejo', ra: 83.633083, dec: 22.014500, distance: 2000, gate: { distance: 0.4 },
    stars: [{ name: 'Pulsar do Caranguejo', mass: 1.4, radius: 1.72e-5, lum: 12, teff: 1.6e6, V: 16.5, pulsar: 29.6, fact: 'O que sobrou da estrela que explodiu: a massa do Sol numa bola de 24 km, que gira 30 vezes por segundo. O pisca do jogo é mais lento, por conforto.' }],
    intro: 'São os restos de uma estrela que explodiu. Astrônomos chineses viram a explosão em 1054, de dia, a olho nu. No meio ficou um pulsar que gira 30 vezes por segundo.' },
  { id: 'anel', type: 'nebulosa', photo: 'anel', wide: 62, name: 'Nebulosa do Anel', ra: 283.396250, dec: 33.028611, distance: 790, gate: { distance: 1.2 },
    stars: [{ name: 'Central do Anel', mass: 0.61, radius: 0.03, lum: 200, teff: 125000, V: 15.75, fact: 'O núcleo que sobrou de uma estrela como o Sol, a mais de 100 mil graus.' }],
    intro: 'É o que o Sol pode virar daqui a uns 7 bilhões de anos: uma estrela no fim da vida que soltou as camadas de fora. O anel cresce até hoje.' },
  { id: 'helix', type: 'nebulosa', photo: 'helix', wide: 70, name: 'Nebulosa da Hélice', ra: 337.410708, dec: -20.837131, distance: 200, gate: { distance: 1 },
    stars: [{ name: 'Central da Hélice', mass: 0.6, radius: 0.025, lum: 90, teff: 104000, V: 13.5, fact: 'Uma anã branca recém-formada, do tamanho de poucas Terras.' }],
    intro: 'É uma das nebulosas mais próximas da Terra, a 650 anos-luz. Pelo formato, ganhou o apelido de Olho de Deus. No meio está a anã branca que restou de uma estrela parecida com o Sol.' },
  { id: 'tarantula', type: 'nebulosa', photo: 'tarantula', wide: 85, name: 'Nebulosa da Tarântula', ra: 84.676667, dec: -69.100833, distance: 49_970, outside: true, crowd: 'fora', gate: { distance: 45 },
    stars: [{ name: 'R136a1', mass: 196, radius: 42.7, lum: 4.7e6, teff: 46000, V: 12.2, fact: 'A estrela mais pesada que se conhece: cerca de 200 vezes a massa do Sol.' }],
    intro: 'Fica em outra galáxia, a Grande Nuvem de Magalhães. É tão brilhante que, se estivesse no lugar da Nebulosa de Órion, faria sombra à noite na Terra. Aqui está a estrela mais pesada que se conhece.' },

  { id: 'vialactea', type: 'galaxia', name: 'Via Láctea vista de fora', ra: 236, dec: 8, distance: 23_500, outside: true, crowd: 'fora', gate: { distance: 4 }, wide: 1, face: true, stars: post('fora da galáxia'),
    intro: 'Daqui se vê a nossa galáxia inteira. É uma reconstrução: ninguém nunca a fotografou de fora. Os braços e a barra seguem os mapas feitos por rádio e pelo satélite Gaia.' },
  { id: 'andromeda', type: 'galaxia', photo: 'andromeda', wide: 72, name: 'Andrômeda', ra: 10.6847, dec: 41.2688, distance: 740_000, outside: true, crowd: 'fora', gate: { distance: 4 }, stars: post('Andrômeda'),
    intro: 'É a grande galáxia mais próxima, com cerca de 1 trilhão de estrelas. A imagem é a maior já feita dela pelo Hubble: 600 fotos, tiradas ao longo de mais de dez anos.' },
  { id: 'triangulo', type: 'galaxia', photo: 'triangulo', wide: 85, name: 'Galáxia do Triângulo', ra: 23.4621, dec: 30.6599, distance: 845_000, outside: true, crowd: 'fora', gate: { distance: 4 }, stars: post('Triângulo'),
    intro: 'É a terceira maior galáxia da nossa vizinhança. Tem cerca de 40 bilhões de estrelas e forma estrelas novas dez vezes mais depressa que a média de Andrômeda.' },
  { id: 'rodamoinho', type: 'galaxia', photo: 'rodamoinho', wide: 72, name: 'Galáxia do Rodamoinho', ra: 202.4696, dec: 47.1952, distance: 8.5e6, outside: true, crowd: 'fora', gate: { distance: 4 }, stars: post('Rodamoinho'),
    intro: 'É a espiral mais bonita do céu para muita gente. A galáxia pequena na ponta passa por trás dela, e a gravidade das duas ajuda a desenhar os braços.' },
  { id: 'sombrero', type: 'galaxia', photo: 'sombrero', wide: 75, name: 'Galáxia do Sombrero', ra: 189.9976, dec: -11.6231, distance: 9.5e6, outside: true, crowd: 'fora', gate: { distance: 4 }, stars: post('Sombrero'),
    intro: 'Vista quase de lado, lembra um chapéu mexicano: um miolo muito claro e uma faixa escura de poeira. No centro há um buraco negro de cerca de 1 bilhão de massas do Sol.' },
  { id: 'antenas', type: 'galaxia', photo: 'antenas', wide: 70, name: 'Galáxias Antenas', ra: 180.4708, dec: -18.8675, distance: 21e6, outside: true, crowd: 'fora', gate: { distance: 4 }, stars: post('Antenas'),
    intro: 'São duas galáxias em plena colisão. O choque do gás acendeu milhões de estrelas novas, nos pontos azuis e rosa. Algo assim pode acontecer um dia entre a Via Láctea e Andrômeda.' },
]);
