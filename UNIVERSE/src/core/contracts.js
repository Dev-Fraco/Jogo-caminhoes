/**
 * Contratos entre módulos: a única lista de eventos válidos. O EventBus recusa nomes fora dela,
 * então um erro de digitação falha na hora em vez de virar silêncio.
 */
export const EVENTS = Object.freeze({
  // Comandos do jogador (ui → spacecraft/travel)
  'command:assist-toggle': 'sem carga',
  'command:regime': '{ index } | { delta }',
  'command:throttle-zero': 'sem carga',
  'command:target-next': 'sem carga',
  'command:target-set': '{ id }',
  'command:align-target': 'sem carga — liga/desliga o alinhamento',
  'command:view-toggle': 'sem carga — cockpit/externa',
  'command:quality': "{ profile: 'economico'|'alto'|'ultra'|'auto' }",
  'command:help-toggle': 'sem carga',
  'command:warp-toggle': 'sem carga — liga ou desliga a dobra na velocidade escolhida (ficção)',
  'command:warp-set': '{ index } — dobra a 5, 50 ou 500 vezes a luz; repetir desliga',
  'command:stand-toggle': 'sem carga — levantar da poltrona ou sentar',
  'command:map-toggle': 'sem carga — mapa do sistema estelar',
  'command:orion-toggle': 'sem carga — conversa com ORION',
  'command:labels-toggle': 'sem carga — nomes dos astros',
  'command:launch': 'sem carga — inicia a contagem, ou a interrompe',
  'command:return-to-pad': 'sem carga — volta à plataforma inicial',
  'command:mute-toggle': 'sem carga',
  'command:volume': '{ value: 0–1 }',
  // Fatos ocorridos (sistemas → interface e, no futuro, ORION/descobertas/áudio)
  'flight:liftoff': '{ bodyId }',
  'flight:frame-changed': '{ from, to }',
  'flight:floor-contact': '{ bodyId, impactSpeed }',
  'flight:regime-changed': '{ regime }',
  'flight:assist-changed': '{ enabled }',
  'nav:target-changed': '{ id }',
  'scale:level-changed': '{ from, to }',
  'stream:ready': '{ id, group, ms }',
  'stream:error': '{ id, group, message }',
  'command:action': 'sem carga — a ação do momento: drone, acoplagem, manutenção, entrega',
  'action:changed': '{ label, ready } — há algo a fazer aqui; label null = nada',
  'flight:docked': '{ id } — presa à estação',
  'flight:undocked': '{ id }',
  'flight:dock-cancelled': 'sem carga — o piloto assumiu durante a acoplagem automática',
  'flight:station-guard': 'sem carga — a zona de proteção da estação segurou a nave',
  'mission:changed': "{ stage: 'tubos'|'robo'|'entregar'|'concluida' }",
  'mission:operation': "{ kind: 'tubo'|'robo', index, state: 'comeco'|'fim'|'perdida' }",
  'ship:work': "{ id, state: 'pendente'|'comeco'|'feito'|'parado'|'acerto'|'erro'|'foto'|'exame', text? } — manutenção, telescópio e amostras",
  'command:mission-restart': 'sem carga — recomeça a missão em Jezero',
  'flight:warp-level': '{ factor }',
  'flight:warp-changed': "{ active, reason: 'ligada'|'desligada'|'chegada'|'travessia' }",
  'flight:wormhole': '{ from, to, duration, system } — entrou; system = novo sistema estelar, ou null se é o mesmo',
  'flight:wormhole-exit': '{ from, to }',
  'command:vr': 'sem carga — entrar no modo VR (só dentro de um clique)',
  'command:summary': '{ id? } — abre um resumo; sem id, o da situação atual',
  'command:stars-toggle': 'sem carga — lista de estrelas',
  'command:gate-set': '{ system } — escolhe aonde leva a boca estelar',
  'gate:changed': '{ system }',
  'system:changed': '{ id } — a nave está em outro sistema estelar',
  'journal:changed': 'sem carga — diário de descobertas',
  'vr:changed': '{ active }',
  'launch:phase': "{ phase: 'contagem'|'interrompida'|'subida'|'concluida' }",
  'audio:voice': '{ clip } — arquivo em public/audio',
  'audio:changed': '{ muted, volume }',
  'walk:changed': '{ active }',
  'walk:room': '{ id, name }',
  'orion:say': '{ text } — fala proativa da assistente',
  'quality:changed': '{ profile, reason }',
});

/**
 * @typedef {Object} BodyState         Estado de um astro num instante
 * @property {import('./UniversalPosition.js').UniversalPosition} position
 * @property {number[]} velocity       m/s, baricêntrica, ICRF
 *
 * @typedef {Object} ControlInput      Entrada unificada de teclado, mouse e toque
 * @property {number} pitch  [-1,1] nariz para cima +
 * @property {number} yaw    [-1,1] nariz para a direita +
 * @property {number} roll   [-1,1] horário +
 * @property {number} strafe [-1,1] direita +
 * @property {number} lift   [-1,1] cima +
 * @property {number} throttleRate [-1,1] variação da alavanca
 * @property {number|null} throttleSet [0,1] posição direta da alavanca (controle de toque)
 * @property {boolean} brake
 */
