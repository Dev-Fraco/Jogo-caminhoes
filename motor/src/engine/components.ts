import { registerComponent as reg } from './scene';
import { DEFAULT_SCRIPT } from './scripting';

/** Componentes que vêm com o motor. Para criar outro: registre aqui e trate o tipo no sistema correspondente. */
export const PRIMITIVES = ['Cubo', 'Cubo chanfrado', 'Esfera', 'Cilindro', 'Cone', 'Cápsula', 'Plano', 'Rampa', 'Rosca'];

reg({
  type: 'MeshRenderer', label: 'Malha', fields: [
    { key: 'mesh', label: 'Malha', type: 'mesh', def: 'Cubo' },
    { key: 'color', label: 'Cor', type: 'color', def: '#d9d9d9' },
    { key: 'texture', label: 'Textura', type: 'texture', def: '' },
    { key: 'uvMode', label: 'Mapeamento', type: 'enum', options: ['Automático', 'UV'], def: 'Automático', when: (p) => !!p.texture },
    { key: 'cutout', label: 'Recortar pela transparência', type: 'bool', def: false, when: (p) => !!p.texture },
    { key: 'tiling', label: 'Repetição', type: 'number', def: 1, min: 0.01, max: 50, step: 0.05, when: (p) => !!p.texture },
    { key: 'bump', label: 'Relevo', type: 'number', def: 1, min: 0, max: 4, step: 0.05, when: (p) => !!p.texture },
    { key: 'metallic', label: 'Metal', type: 'number', def: 0, min: 0, max: 1, step: 0.01 },
    { key: 'roughness', label: 'Aspereza', type: 'number', def: 0.6, min: 0.04, max: 1, step: 0.01 },
    { key: 'emission', label: 'Cor da emissão', type: 'color', def: '#000000' },
    { key: 'emissionPower', label: 'Força da emissão', type: 'number', def: 1, min: 0, max: 30, step: 0.1 },
    { key: 'opacity', label: 'Opacidade', type: 'number', def: 1, min: 0, max: 1, step: 0.01 },
    { key: 'castShadow', label: 'Projeta sombra', type: 'bool', def: true },
  ],
});
reg({
  type: 'Light', label: 'Luz', fields: [
    { key: 'kind', label: 'Tipo', type: 'enum', options: ['Direcional', 'Ponto', 'Holofote'], def: 'Ponto' },
    { key: 'color', label: 'Cor', type: 'color', def: '#fff1dc' },
    { key: 'intensity', label: 'Intensidade', type: 'number', def: 3, min: 0, max: 200, step: 0.1 },
    { key: 'range', label: 'Alcance', type: 'number', def: 12, min: 0.1, max: 200, step: 0.5, when: (p) => p.kind !== 'Direcional' },
    { key: 'angle', label: 'Abertura', type: 'number', def: 45, min: 5, max: 160, step: 1, when: (p) => p.kind === 'Holofote' },
    { key: 'shadows', label: 'Sombras', type: 'bool', def: true, when: (p) => p.kind === 'Direcional' },
  ],
});
reg({
  type: 'Camera', label: 'Câmera', fields: [
    { key: 'fov', label: 'Campo de visão', type: 'number', def: 60, min: 10, max: 120, step: 1 },
    { key: 'near', label: 'Plano próximo', type: 'number', def: 0.1, min: 0.01, max: 10, step: 0.01 },
    { key: 'far', label: 'Plano distante', type: 'number', def: 1500, min: 10, max: 10000, step: 10 },
  ],
});
reg({
  type: 'CameraFollow', label: 'Seguir alvo', fields: [
    { key: 'target', label: 'Alvo', type: 'ref', def: '' },
    { key: 'distance', label: 'Distância', type: 'number', def: 8, min: 0, max: 60, step: 0.1 },
    { key: 'height', label: 'Altura', type: 'number', def: 3, min: -10, max: 40, step: 0.1 },
    { key: 'lookHeight', label: 'Altura do olhar', type: 'number', def: 1.5, min: -5, max: 20, step: 0.1 },
    { key: 'smooth', label: 'Suavidade', type: 'number', def: 5, min: 0.5, max: 30, step: 0.5 },
  ],
});
reg({
  type: 'Rigidbody', label: 'Corpo rígido', fields: [
    { key: 'mass', label: 'Massa (kg)', type: 'number', def: 1, min: 0.01, max: 100000, step: 1 },
    { key: 'drag', label: 'Arrasto', type: 'number', def: 0.01, min: 0, max: 1, step: 0.01 },
    { key: 'angularDrag', label: 'Arrasto angular', type: 'number', def: 0.05, min: 0, max: 1, step: 0.01 },
    { key: 'kinematic', label: 'Cinemático', type: 'bool', def: false },
    { key: 'freezeRotation', label: 'Travar rotação', type: 'bool', def: false },
  ],
});
reg({
  type: 'Collider', label: 'Colisor', multiple: true, fields: [
    { key: 'shape', label: 'Forma', type: 'enum', options: ['Caixa', 'Esfera', 'Cilindro', 'Rampa', 'Plano'], def: 'Caixa' },
    { key: 'size', label: 'Tamanho', type: 'vec3', def: [1, 1, 1] },
    { key: 'center', label: 'Centro', type: 'vec3', def: [0, 0, 0] },
    { key: 'friction', label: 'Atrito', type: 'number', def: 0.6, min: 0, max: 2, step: 0.05 },
    { key: 'bounce', label: 'Quique', type: 'number', def: 0.1, min: 0, max: 1, step: 0.05 },
    { key: 'trigger', label: 'É gatilho', type: 'bool', def: false },
  ],
});
reg({
  type: 'Joint', label: 'Engate', multiple: true, fields: [
    { key: 'target', label: 'Ligado a', type: 'ref', def: '' },
    { key: 'anchor', label: 'Ponto de engate', type: 'vec3', def: [0, 0, 0] },
  ],
});
reg({
  type: 'Vehicle', label: 'Veículo', fields: [
    { key: 'control', label: 'Controle', type: 'enum', options: ['Jogador', 'Script', 'Rebocado'], def: 'Jogador' },
    { key: 'engine', label: 'Força do motor (N)', type: 'number', def: 9000, min: 0, max: 200000, step: 100 },
    { key: 'brake', label: 'Freio (m/s²)', type: 'number', def: 7, min: 0, max: 30, step: 0.5 },
    { key: 'maxSteer', label: 'Esterço (graus)', type: 'number', def: 32, min: 0, max: 60, step: 1 },
    { key: 'topSpeed', label: 'Velocidade máxima (km/h)', type: 'number', def: 110, min: 1, max: 400, step: 5 },
    { key: 'stiffness', label: 'Rigidez da suspensão', type: 'number', def: 35, min: 5, max: 200, step: 1 },
    { key: 'travel', label: 'Curso da suspensão', type: 'number', def: 0.3, min: 0.05, max: 1, step: 0.01 },
    { key: 'grip', label: 'Aderência', type: 'number', def: 2.2, min: 0.1, max: 10, step: 0.1 },
  ],
});
reg({
  type: 'Wheel', label: 'Roda', fields: [
    { key: 'radius', label: 'Raio', type: 'number', def: 0.5, min: 0.05, max: 5, step: 0.01 },
    { key: 'motor', label: 'Tração', type: 'bool', def: true },
    { key: 'steer', label: 'Direção', type: 'bool', def: false },
  ],
});
reg({
  type: 'Road', label: 'Estrada', fields: [
    { key: 'width', label: 'Largura', type: 'number', def: 8, min: 1, max: 40, step: 0.5 },
    { key: 'closed', label: 'Circuito fechado', type: 'bool', def: true },
    { key: 'detail', label: 'Detalhe por trecho', type: 'number', def: 14, min: 2, max: 40, step: 1 },
    { key: 'collider', label: 'Tem colisão', type: 'bool', def: true },
  ],
});
reg({
  type: 'Particles', label: 'Partículas', fields: [
    { key: 'rate', label: 'Por segundo', type: 'number', def: 30, min: 0, max: 400, step: 1 },
    { key: 'life', label: 'Vida (s)', type: 'number', def: 2, min: 0.1, max: 20, step: 0.1 },
    { key: 'speed', label: 'Velocidade', type: 'number', def: 1.5, min: 0, max: 50, step: 0.1 },
    { key: 'spread', label: 'Abertura', type: 'number', def: 15, min: 0, max: 180, step: 1 },
    { key: 'gravity', label: 'Gravidade', type: 'number', def: 0, min: -5, max: 5, step: 0.05 },
    { key: 'sizeStart', label: 'Tamanho inicial', type: 'number', def: 0.2, min: 0, max: 20, step: 0.05 },
    { key: 'sizeEnd', label: 'Tamanho final', type: 'number', def: 1, min: 0, max: 20, step: 0.05 },
    { key: 'colorStart', label: 'Cor inicial', type: 'color', def: '#ffffff' },
    { key: 'colorEnd', label: 'Cor final', type: 'color', def: '#888888' },
    { key: 'opacity', label: 'Opacidade', type: 'number', def: 0.5, min: 0, max: 1, step: 0.01 },
    { key: 'glow', label: 'Brilho (soma luz)', type: 'bool', def: false },
  ],
});
reg({
  type: 'Script', label: 'Script', multiple: true, fields: [
    { key: 'name', label: 'Nome', type: 'text', def: 'NovoScript' },
    { key: 'params', label: 'Parâmetros', type: 'params', def: {} },
    { key: 'code', label: 'Código', type: 'code', def: DEFAULT_SCRIPT },
  ],
});
