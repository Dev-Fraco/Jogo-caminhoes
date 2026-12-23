import './styles/main.css';
import { AudioSystem } from './audio/AudioSystem.js';
import { PHYSICS } from './config/physics.js';
import { EventBus } from './core/EventBus.js';
import { FixedClock } from './core/FixedClock.js';
import { GameLoop } from './core/GameLoop.js';
import { SystemManager } from './core/SystemManager.js';
import { PhysicsWorld } from './physics/PhysicsWorld.js';
import { CameraRig } from './render/CameraRig.js';
import { GraphicsSystem } from './render/GraphicsSystem.js';
import { SettingsStore } from './save/SettingsStore.js';
import { Storage } from './save/Storage.js';
import { BootScreen } from './ui/BootScreen.js';
import { Hud } from './ui/Hud.js';
import { ProvingGroundPanel } from './ui/panels/ProvingGroundPanel.js';
import { DrivePanel } from './ui/panels/DrivePanel.js';
import { TrackPanel } from './ui/panels/TrackPanel.js';
import { DriveScene } from './world/drive/DriveScene.js';
import { DRIVE_CAMERA_LABELS, registerDriveCameras } from './world/drive/driveCameras.js';
import { TrackScene } from './world/interlagos/TrackScene.js';
import { TRACK_CAMERA_LABELS, registerTrackCameras } from './world/interlagos/trackCameras.js';
import { ProvingGround } from './world/provingGround/ProvingGround.js';
import { PROVING_CAMERA_LABELS, registerProvingCameras } from './world/provingGround/cameras.js';

const boot = new BootScreen();

function report(error) {
  console.error(error);
  boot.fail(`Algo deu errado e o simulador parou. Recarregue a página. Detalhe: ${error?.message ?? error}`);
}

/** Cada cenário entrega o mundo, as câmeras e o painel; o restante do jogo não sabe qual está aberto. */
const TRACK_BASE = `${import.meta.env.BASE_URL}tracks/interlagos/`;
const SCENES = {
  drive: ({ physics, graphics, settings, bus, clock }) => {
    const world = new DriveScene({ physics, graphics, settings, bus, clock, base: TRACK_BASE });
    return { world, registerModes: (rig) => registerDriveCameras(rig, world), cameraLabels: DRIVE_CAMERA_LABELS, panel: new DrivePanel({ scene: world, settings, bus, graphics }) };
  },
  interlagos: ({ physics, graphics }) => {
    const world = new TrackScene({ physics, graphics, base: TRACK_BASE });
    return { world, registerModes: (rig) => registerTrackCameras(rig, world), cameraLabels: TRACK_CAMERA_LABELS, panel: new TrackPanel({ scene: world }) };
  },
  provingGround: ({ physics, graphics, clock }) => {
    const world = new ProvingGround({ physics, graphics });
    return { world, registerModes: (rig) => registerProvingCameras(rig, world), cameraLabels: PROVING_CAMERA_LABELS, panel: new ProvingGroundPanel({ ground: world, clock }) };
  },
};

/** Único lugar que conhece todos os módulos: cria, conecta e inicia. */
async function start() {
  const canvas = document.getElementById('view');
  if (!window.WebGL2RenderingContext) {
    boot.fail('Este navegador não tem WebGL 2. Atualize o Chrome ou o Android System WebView e tente de novo.');
    return;
  }
  const bus = new EventBus();
  const storage = await Storage.open();
  const settings = new SettingsStore(storage, bus);
  await settings.load();

  const clock = new FixedClock({ step: PHYSICS.step, maxStepsPerFrame: PHYSICS.maxStepsPerFrame });
  const systems = new SystemManager();
  const physics = new PhysicsWorld({ bus });
  const graphics = new GraphicsSystem({ canvas, settings, bus });
  const { world, registerModes, cameraLabels, panel } = SCENES[settings.get('scene')]({ physics, graphics, clock, settings, bus });
  const cameraKey = world.cameraSetting;
  const cameras = new CameraRig({ graphics, settings, bus, canvas, settingKey: cameraKey, registerModes });
  const loop = new GameLoop({ clock, systems, render: () => graphics.render(), onError: report });
  const hud = new Hud({ settings, storage, bus, clock, loop, physics, graphics, panel, cameraKey, cameraLabels });

  // A ordem importa: física → mundo lê o resultado → câmera segue o mundo → interface.
  // Os gráficos vêm antes por criarem o renderizador, e a luz tolera um quadro de atraso em relação à câmera.
  systems.add(physics).add(graphics).add(world).add(cameras).add(hud);
  const audio = new AudioSystem({ world, graphics, settings, bus });
  systems.add(audio);
  systems.add({ name: 'adaptiveQuality', update: () => graphics.sampleFrame(loop.stats.frameMs) });
  await systems.init({ bus, settings }, (...args) => boot.progress(...args));

  bus.on('graphics:context', ({ lost }) => boot.notice(lost ? 'O aparelho liberou a placa de vídeo. Restaurando a imagem' : ''));
  loop.start();
  boot.done();

  if (import.meta.hot) import.meta.hot.accept(() => location.reload());
  // Acesso pelo console e pelos testes de navegador.
  window.__apex = { bus, clock, loop, settings, storage, physics, graphics, world, cameras, audio };
}

start().catch(report);
