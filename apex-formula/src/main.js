import './styles/main.css';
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
import { ProvingGround } from './world/provingGround/ProvingGround.js';

const boot = new BootScreen();

function report(error) {
  console.error(error);
  boot.fail(`Algo deu errado e o simulador parou. Recarregue a página. Detalhe: ${error?.message ?? error}`);
}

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
  const ground = new ProvingGround({ physics, graphics });
  const cameras = new CameraRig({ graphics, settings, bus, canvas });
  cameras.getTarget = () => ground.sledPosition;
  const loop = new GameLoop({ clock, systems, render: () => graphics.render(), onError: report });
  const hud = new Hud({ settings, storage, bus, clock, loop, physics, graphics, ground });

  // A ordem importa: física → mundo lê o resultado → câmera segue o mundo → interface.
  // Os gráficos vêm antes por criarem o renderizador, e a luz tolera um quadro de atraso em relação à câmera.
  systems.add(physics).add(graphics).add(ground).add(cameras).add(hud);
  systems.add({ name: 'adaptiveQuality', update: () => graphics.sampleFrame(loop.stats.frameMs) });
  await systems.init({ bus, settings }, (...args) => boot.progress(...args));

  bus.on('graphics:context', ({ lost }) => boot.notice(lost ? 'O aparelho liberou a placa de vídeo. Restaurando a imagem' : ''));
  loop.start();
  boot.done();

  if (import.meta.hot) import.meta.hot.accept(() => location.reload());
  // Acesso pelo console e pelos testes de navegador.
  window.__apex = { bus, clock, loop, settings, storage, physics, graphics, ground, cameras };
}

start().catch(report);
