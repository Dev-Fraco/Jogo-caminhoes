import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_PHOTOS, fullPhoto, readPhotos, readVideo, samplePhotos, toJPEG } from '../../motor/src/scan/capture';
import { autoTolerance, backgroundDistance, buildMask, dropHand, type Photo } from '../../motor/src/scan/mask';
import { dress, shapeOf } from '../../motor/src/scan/dress';
import { paint as paintMesh } from '../../motor/src/scan/paint';
import { reconstruct, writeGLB } from '../../motor/src/scan/reconstruct';
import { reconstructRound } from '../../motor/src/scan/round';
import { SURE, findRide, rideOf, type Ride } from './bike';
import { cutout } from './cutout';
import { People } from './people';
import { QuotaError, account, bounds, cloudReady, cutPNG, getKey, imagine, pickSides, setKey, warm } from './cloud';
import { isApp, onBack, shareFile } from './native';
import { deleteModel, download, fileName, listModels, saveImages, saveModel, share, type Model } from './library';
import { GOOD, grade, learn, measure, newTeam, rivalry, studyAngles, studyPhotos, strangers, suspects, usual, type Agent, type State } from './team';
import { Viewer } from './viewer';

interface Shot extends Photo { id: number; dist: Float32Array; fix: Uint8Array; tol: number; mask: Uint8Array; ai: boolean; /** a foto como chegou, para recortar de novo junto com outras */ raw: Photo; /** onde está o objeto: x, y, largura, altura */ box: Box | null }
type Box = [number, number, number, number];
const MIN = 6, CLOUD = cloudReady(), UNNAMED = 'Meu objeto';
/** O recorte de novo, depois de mexer no ajuste ou no pincel. */
const cut = (s: Omit<Shot, 'mask' | 'box'>, tol = s.tol): Shot => { const mask = buildMask(s.dist, s.w, s.h, tol, s.fix, s.ai, !!s.fine); return { ...s, tol, mask, box: bounds(mask, s.w) }; };
const NO_SIDE = 'Não achei as duas rodas. Mande uma foto da moto bem de lado, inteira, com os dois pneus aparecendo.';
const NO_BODY = 'Não achei uma pessoa de corpo inteiro. Mande fotos da cabeça aos pés, com os braços um pouco abertos.';
/** Acima disso o app trata como pessoa sem perguntar. */
const PERSON = 0.6;
let nextId = 1;
/** A foto que mais conta sobre a forma: nem de frente nem de lado, com largura no meio das outras. Entre parecidas, a primeira. */
const bestSide = (all: Shot[]) => {
  const w = all.map((s) => (s.box ? Math.log(s.box[2] / s.box[3]) : NaN)), ok = w.filter((v) => !Number.isNaN(v)), lo = Math.min(...ok), hi = Math.max(...ok), far = w.map((v) => Math.abs(v - (lo + hi) / 2));
  return far.findIndex((v) => v <= Math.min(...far.filter((x) => !Number.isNaN(x))) + (hi - lo) * 0.12);
};
type Goal = 'auto' | 'pessoa' | 'moto' | '3d' | 'ia' | 'png';
const lastGoal = (): Goal => { try { const g = localStorage.getItem('fotos3d.ordem2'); return g === 'png' || g === 'moto' || g === 'pessoa' || g === '3d' || (g === 'ia' && CLOUD) ? g : 'auto'; } catch { return 'auto'; } };
const newId = () => crypto.randomUUID?.() ?? String(Math.random());
const rest = () => new Promise<void>((r) => setTimeout(r));
const number = (v: number, d: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });

export function App() {
  const [page, setPage] = useState<'inicio' | 'fotos' | 'modelo'>('inicio');
  const [shots, setShots] = useState<Shot[]>([]), [cur, setCur] = useState(0), [brush, setBrush] = useState<0 | 1 | 2>(0);
  const [name, setName] = useState(UNNAMED), [height, setHeight] = useState('10'), [elevation, setElevation] = useState<number | 'auto'>('auto'), [fine, setFine] = useState(false), [direction, setDirection] = useState<1 | -1 | 0>(0);
  const [busy, setBusy] = useState(''), [part, setPart] = useState(0), [error, setError] = useState(''), [note, setNote] = useState(''), [models, setModels] = useState<Model[]>([]), [model, setModel] = useState<Model | null>(null), [low, setLow] = useState(false), [round, setRound] = useState(false), [built, setBuilt] = useState(''), [asking, setAsking] = useState('');
  const [team, setTeam] = useState<Agent[] | null>(null), [goal, setGoal] = useState<Goal>(lastGoal), won = useRef<[number, number]>([0, 0]), doubt = useRef(''), form = useRef({ name, height, elevation });
  form.current = { name, height, elevation }; // a equipe trabalha por muito tempo: lê sempre o que está na tela agora
  const photos = useRef<HTMLInputElement>(null), video = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null), stop = useRef(false);
  const [many, setMany] = useState(false), [fast, setFast] = useState(false), [key, setKeyText] = useState(getKey), [askKey, setAskKey] = useState(false), [who, setWho] = useState(''), [checking, setChecking] = useState(false), [saved, setSaved] = useState(''), [unsaved, setUnsaved] = useState(''), [whole, setWhole] = useState(false), [chosen, setChosen] = useState<number[] | null>(null);
  const shot = shots[Math.min(cur, shots.length - 1)], lost = shots.findIndex((s) => !s.box);
  const auto = useMemo(() => pickSides(shots.map((s) => (s.box ? s.box[2] / s.box[3] : 0))).map((i) => shots[i].id), [shots]), four = many && shots.length > 1;
  const pick = four ? shots.filter((s) => (chosen ?? auto).includes(s.id)) : shot ? [shot] : [];
  const refresh = () => listModels().then(setModels).catch(() => {}); // sem armazenamento (janela anônima): o app funciona, só não guarda
  useEffect(() => { void refresh(); }, []);
  useEffect(() => { scrollTo(0, 0); }, [page]);
  useEffect(() => { setSaved(''); setUnsaved(''); }, [page, shot]);
  useEffect(() => { if (CLOUD && page === 'fotos') warm(); }, [page, key]);
  useEffect(() => onBack(() => { if (busy) { stop.current = true; return true; } if (page === 'inicio') return false; setError(''); setPage(page === 'modelo' && own ? 'fotos' : 'inicio'); return true; }));

  const tick = (t: string, f = 0) => { if (stop.current) throw new Error('cancelado'); setBusy(t); setPart(f); };
  const run = async (f: () => Promise<void>) => {
    stop.current = false; setError(''); setPart(0); setBusy('Preparando');
    try { await f(); } catch (e) { if (!stop.current) setError((e as Error).message); setTeam((t) => t && t.map((a) => (a.state === 'trabalha' ? { ...a, state: 'aviso', text: stop.current ? 'Cancelado.' : 'Parou aqui.' } : a))); }
    finally { setBusy(''); setTeam((t) => t && t.map((a) => (a.state === 'espera' ? { ...a, text: 'Sem trabalho desta vez.' } : a))); }
  };
  /** Um agente da equipe começa, termina ou avisa. `swap`: quem saiu e quem entrou. */
  const agent = (id: number, state: State, text = '', swap?: string) => setTeam((t) => (t ?? newTeam()).map((a) => (a.id === id ? { ...a, state, text, swaps: swap ? [...a.swaps, swap] : a.swaps } : a)));
  /** Gerente: dá nota a cada recorte. Nota ruim, o método sai e outro refaz; fica o melhor dos dois. */
  const inspect = async (list: Shot[], first: number): Promise<Shot[]> => {
    agent(4, 'trabalha'); const looks = list.map((s) => measure(s.mask, s.w, s.h)), common = usual(looks.filter((l) => grade(l).score >= GOOD)), both = rivalry(), out = [...list], weak: number[] = []; let swaps = 0;
    for (const [i, s] of list.entries()) {
      tick(`Avaliando o recorte ${i + 1} de ${list.length}`, i / list.length); await rest();
      const g = grade(looks[i], common); let top = g.score;
      if (s.ai && !s.fine && (g.score < GOOD || both)) {
        const dist = backgroundDistance(s), again = cut({ ...s, dist, ai: false, tol: autoTolerance(dist, s.w, s.h) }), r = grade(measure(again.mask, s.w, s.h), common);
        if (r.score > g.score + 0.1) { out[i] = again; top = r.score; swaps++; agent(4, 'trabalha', '', `Foto ${first + i + 1}: a IA saiu, porque ${g.why}. Entrou o recorte por cor.`); }
      }
      if (top < GOOD) weak.push(first + i + 1);
    }
    won.current = [list.length - swaps, swaps];
    doubt.current = weak.length ? `Confira ${weak.length > 1 ? 'as fotos' : 'a foto'} ${weak.join(', ')}.` : '';
    agent(4, weak.length ? 'aviso' : 'pronto', doubt.current || list.length > 1 ? `${list.length} recortes aprovados.` : 'Recorte aprovado.');
    return out;
  };
  const add = (get: () => Promise<Photo[]>, replace: boolean) => run(async () => {
    setNote(''); setTeam(newTeam()); agent(9, 'pronto', { auto: 'Ordem: pessoa e moto viram modelo de jogo; o resto eu monto com as fotos.', pessoa: 'Ordem: modelar uma pessoa para jogo.', moto: 'Ordem: modelar uma moto para jogo.', '3d': 'Ordem: recortar e montar o 3D.', ia: 'Ordem: recortar e criar com a IA da internet.', png: 'Ordem: só recortar em PNG.' }[goal]);
    const fresh = await get(); let out: Shot[] = [];
    // Capturas da mesma tela têm de ser recortadas juntas, no mesmo enquadramento, senão o 3D sai quebrado
    const again = !replace && shots.some((s) => s.fine && fresh.some((f) => f.w === s.raw.w && f.h === s.raw.h)), raws = again ? [...shots.map((s) => s.raw), ...fresh] : fresh; let list = raws;
    if (!replace && shots.length + fresh.length > MAX_PHOTOS) throw new Error(`O máximo é ${MAX_PHOTOS} fotos. Remova algumas antes de juntar mais.`);
    agent(6, 'trabalha'); tick('Estudando as fotos'); await rest(); const first = replace || again ? 0 : shots.length, seen = studyPhotos(list, first); agent(6, seen.warn ? 'aviso' : 'pronto', seen.text); agent(1, 'trabalha');
    let alpha: Uint8Array[] | null = null;
    try { const cuts = await cutout(list, tick); list = cuts.map((c) => c.photo); alpha = cuts.map((c) => c.alpha); } catch (e) { if (stop.current) throw e; setNote('O recorte automático falhou. Usei um mais simples. Confira cada foto.'); }
    // Mão e pele fazem parte de uma pessoa: descobre antes, para não apagar como se fosse a mão segurando o objeto
    let folk = false;
    if (alpha && (goal === 'pessoa' || goal === 'auto')) folk = await withPeople(async (g) => { tick('Vendo se é uma pessoa'); if (goal === 'pessoa') return true; const some = [...new Set([0, Math.floor(list.length / 3), Math.floor((2 * list.length) / 3)])]; let sum = 0; for (const i of some) { const v = await g.see(list[i], alpha![i]); if (v < 0.2) return false; sum += v; } return sum / some.length > PERSON; });
    for (const [i, p] of list.entries()) {
      tick(`Separando o objeto do fundo, foto ${i + 1} de ${list.length}`, i / list.length); await rest();
      const ai = !!alpha; if (alpha && !p.fine && !folk) dropHand(p, alpha[i]); // captura de tela não tem mão
      const dist = alpha ? Float32Array.from(alpha[i], (a) => (a / 255) * 60) : backgroundDistance(p), tol = ai ? 30 : autoTolerance(dist, p.w, p.h);
      const s = cut({ ...p, raw: raws[i], id: nextId++, ai, dist, fix: new Uint8Array(p.w * p.h), tol }); if (s.fine) s.fine.mask = s.mask;
      out.push(s);
    }
    agent(1, 'pronto', `${out.length} ${out.length > 1 ? 'fotos recortadas' : 'foto recortada'} ${alpha ? 'pela IA' : 'por cor'}.`); out = await inspect(out, first);
    const all = replace || again ? out : [...shots, ...out];
    setBuilt(''); setChosen(null); setShots(all); if (replace) { setCur(0); setDirection(0); } setPage('fotos');
    if (goal === 'png') return;
    if (folk) { await makePerson(all, newId()); return; }
    if (goal === 'auto' || goal === 'moto') {
      const ride = findRide(all); if (ride && (goal === 'moto' || ride.score > SURE)) { await makeBike(all, ride, newId()); return; }
      if (goal === 'moto') { agent(2, 'aviso', NO_SIDE); throw new Error(NO_SIDE); }
    }
    if (goal === 'ia') { const i = bestSide(all); if (i >= 0) { setCur(i); await imagineAll(all, [all[i]]); } return; }
    if (all.length < MIN) { agent(2, 'aviso', `Para montar só com as fotos, ${all.length === MIN - 1 ? 'falta 1' : `faltam ${MIN - all.length}`}.${CLOUD ? ' Com menos, toque em Criar com IA.' : ''}`); return; }
    if (all.every((x) => x.box)) await make(all, 0, newId());
  });
  const send = (files: File[], replace: boolean) => {
    if (replace && files.length) { setName(UNNAMED); setHeight('10'); setElevation('auto'); } // objeto novo não herda o nome e a altura do anterior
    const film = files.find((f) => f.type.startsWith('video/')), pics = files.filter((f) => !f.type.startsWith('video/'));
    if (film) void add(() => readVideo(film, 24, tick), true); else if (pics.length) void add(() => readPhotos(pics, tick), replace);
  };
  const example = () => { setName('Caminhão'); setHeight('320'); setElevation('auto'); void add(() => samplePhotos(tick), true); };
  const update = (id: number, tol: number) => setShots((s) => s.map((x) => (x.id === id ? cut(x, tol) : x)));
  const move = (d: number) => { const j = cur + d, s = [...shots]; [s[cur], s[j]] = [s[j], s[cur]]; setShots(s); setCur(j); };

  const build = (dir: 1 | -1 | 0) => run(async () => {
    setTeam(newTeam()); agent(9, 'pronto', 'Ordem: montar o 3D de novo.');
    await make(shots, dir, own ? model!.id : newId()); // inverter troca o modelo na lista, não cria outro
  });
  /** Moto: em vez de copiar a superfície das fotos, molda uma moto pronta, de peças separadas, no contorno e nas cores delas. */
  const makeBike = async (all: Shot[], ride: Ride, id: string) => {
    agent(2, 'trabalha'); agent(7, 'pronto', `Foto ${ride.side + 1} de lado${ride.front >= 0 ? `, foto ${ride.front + 1} para a largura` : ''}.`);
    const b = await rideOf(all, ride, fine, async (f, s) => { tick(s, f); if (f > 0.3) agent(3, 'trabalha'); await rest(); }), pct = Math.round(b.match * 100), size = b.size.map((v) => number(v, 2)).join(' x ');
    agent(2, 'pronto', `Moto modelada com ${number(b.triangles, 0)} triângulos. Rodas, guidão e balança são peças separadas.`); agent(3, 'pronto', b.same ? 'Cores e desenhos iguais aos da foto.' : 'Cores tiradas da foto, peça por peça.');
    agent(5, pct < 80 ? 'aviso' : 'pronto', `O modelo bate em ${pct}% com o contorno da foto.${pct < 80 ? ' Esta moto é bem diferente da moto-base.' : ''}`); agent(8, 'pronto', learn(won.current[0], won.current[1])); won.current = [0, 0];
    setRound(true); setLow(false); setBuilt(id); setModel({ id, name: form.current.name.trim() === UNNAMED ? 'Minha moto' : form.current.name.trim(), glb: b.glb, thumb: '', at: Date.now(), info: `Pronta para jogo: ${number(b.triangles, 0)} triângulos, ${size} m, com rodas, guidão e balança separados. É a moto-base do app moldada na sua foto (${pct}% do contorno).` }); setPage('modelo');
  };
  /** Abre o modelador de pessoas e fecha no fim. O Cancelar vale na hora, mesmo no meio de uma conta longa. */
  const withPeople = async <T,>(f: (g: People) => Promise<T>) => {
    const g = new People(), watch = setInterval(() => { if (stop.current) g.close(); }, 200);
    try { return await f(g); } finally { clearInterval(watch); g.close(); }
  };
  /** Pessoa: molda um corpo-base com esqueleto no corpo e no rosto das fotos. */
  const makePerson = async (all: Shot[], id: string) => {
    agent(2, 'trabalha'); const cm = parseFloat(form.current.height.replace(',', '.')), list = all.filter((s) => s.box); if (!list.length) throw new Error(NO_BODY);
    const b = await withPeople((g) => g.model(list, list.map((s) => Uint8Array.from(s.mask, (v) => (v ? 255 : 0))), cm >= 100 && cm <= 220 ? cm : 0, (f, s) => { if (stop.current) return; setBusy(s); setPart(f); if (f > 0.6) agent(3, 'trabalha'); }));
    const pct = Math.round(b.match * 100);
    agent(2, 'pronto', `Corpo com ${number(b.triangles, 0)} triângulos e esqueleto.`); agent(3, 'pronto', 'Pele, rosto e roupa pintados com as suas fotos.'); agent(5, pct < 80 ? 'aviso' : 'pronto', `O modelo bate em ${pct}% com o contorno das fotos.`); agent(7, 'pronto', `${b.used} de ${list.length} fotos usadas.`); agent(8, 'pronto', learn(won.current[0], won.current[1])); won.current = [0, 0];
    setRound(true); setLow(false); setBuilt(id); setModel({ id, name: form.current.name.trim() === UNNAMED ? 'Meu personagem' : form.current.name.trim(), glb: b.glb, thumb: '', at: Date.now(), info: `Personagem para jogo: ${number(b.triangles, 0)} triângulos, ${number(b.height, 2)} m, com esqueleto e animações (${b.clips.join(', ')}). Bate em ${pct}% com o contorno das fotos.` }); setPage('modelo');
  };
  const asPerson = () => run(async () => { setTeam(newTeam()); agent(9, 'pronto', 'Ordem: modelar uma pessoa para jogo.'); await makePerson(shots, own ? model!.id : newId()); });
  const asBike = () => run(async () => { setTeam(newTeam()); agent(9, 'pronto', 'Ordem: modelar uma moto para jogo.'); const ride = findRide(shots); if (!ride) throw new Error(NO_SIDE); await makeBike(shots, ride, own ? model!.id : newId()); });
  const make = async (all: Shot[], dir: 1 | -1 | 0, id: string) => {
    // Gerente: foto de outro objeto estraga o modelo inteiro. Fica na lista, mas fora do 3D
    const alien = strangers(all), shots = all.length - alien.length >= MIN && alien.length <= all.length / 3 ? all.filter((_, i) => !alien.includes(i)) : all;
    if (alien.length) agent(4, 'aviso', `${doubt.current} ${shots === all ? `Parece haver objetos ou recortes diferentes. Olhe ${alien.length > 1 ? 'as fotos' : 'a foto'} ${alien.map((i) => i + 1).join(', ')}.` : `${shots.length} fotos usadas no 3D.`}`.trim(), shots === all ? undefined : `${alien.length > 1 ? 'Ficaram' : 'Ficou'} de fora do 3D: ${alien.length > 1 ? 'fotos' : 'foto'} ${alien.map((i) => i + 1).join(', ')}. Parece outro objeto.`);
    const cm = parseFloat(form.current.height.replace(',', '.'));
    if (!(cm > 0 && cm <= 100000)) throw new Error('Escreva a altura real do objeto em centímetros, por exemplo 10.');
    const save = (id: string, glb: ArrayBuffer, size: number[], rest: string) => {
      setBuilt(id); setModel({ id, name: form.current.name.trim() || UNNAMED, glb, thumb: '', at: Date.now(), info: `${size.map((v) => number(v * 100, 1)).join(' x ')} cm${form.current.height === '10' ? ' (altura suposta)' : ''}, ${rest}` }); setPage('modelo');
    };
    const report = async (f: number, s: string) => { tick(s, f); await rest(); };
    // Lata, garrafa, pote: caminho próprio, bem mais nítido. Se não for redondo, devolve null e segue o normal
    agent(2, 'trabalha'); const o = await reconstructRound(shots, { height: cm / 100, width: fine ? 4096 : 3072, detail: (k) => fullPhoto(shots[k]), onProgress: report });
    setRound(!!o);
    if (o) { agent(2, 'pronto', 'Objeto redondo: usei o método de lata e garrafa.'); agent(7, 'pronto', 'Fotos alinhadas pelo desenho do rótulo.'); agent(3, 'pronto', 'Rótulo colado em volta.'); agent(5, 'pronto', 'Conferi a forma: é redondo mesmo.'); agent(8, 'pronto', learn(won.current[0], won.current[1])); won.current = [0, 0]; setLow(false); save(id, writeGLB(o.mesh, await toJPEG(o.image), 'image/jpeg', name), o.mesh.size, `${number(o.mesh.indices.length / 3, 0)} triângulos. Objeto redondo: juntei as fotos pelo desenho do rótulo.`); return; }
    const sculpt = (list: Shot[], lead = '') => reconstruct(list, { direction: dir, elevation, height: cm / 100, resolution: fine ? 176 : 128, onProgress: (f, s) => report(f, lead + s) });
    let used = shots, r = await sculpt(used); agent(2, 'pronto', `${number(r.mesh.indices.length / 3, 0)} triângulos.`);
    // Supervisor: a foto que mais destoa do modelo sai, a equipe refaz, e só vale se melhorar
    agent(5, 'trabalha'); const pct = (v: number) => `${Math.round(v * 100)}%`, before = r.mesh.agreement, whole = used; let gone = '';
    if (whole.length > MIN) for (const k of suspects(r.each)) {
      const n = all.indexOf(whole[k]) + 1, fewer = whole.filter((_, i) => i !== k), t = await sculpt(fewer, `Testando sem a foto ${n}. `);
      if (t.mesh.agreement > r.mesh.agreement + 0.01) { r = t; used = fewer; gone = `A foto ${n} não batia com as outras e saiu. A concordância foi de ${pct(before)} para ${pct(t.mesh.agreement)}.`; }
    }
    if (gone) { agent(5, 'trabalha', '', gone); agent(2, 'pronto', `Refeito com ${used.length} fotos: ${number(r.mesh.indices.length / 3, 0)} triângulos.`); }
    const poor = r.mesh.agreement < 0.9, view = studyAngles(r.yaw, used.map((s) => all.indexOf(s) + 1));
    agent(5, poor ? 'aviso' : 'pronto', `As fotos concordam em ${pct(r.mesh.agreement)}. ${poor ? 'O modelo pode sair torto.' : 'Modelo aprovado.'}`); agent(7, view.warn ? 'aviso' : 'pronto', view.text); agent(3, 'trabalha');
    tick('Colando as fotos no modelo', 0.97); await rest();
    const skin = await paintMesh({ ...r.mesh, views: used, cameras: r.cameras }, { size: fine ? 4096 : 2048, photo: (k) => fullPhoto(used[k]), onProgress: (f) => report(0.97 + f * 0.03, 'Colando as fotos no modelo') });
    const glb = writeGLB({ ...r.mesh, ...skin }, await toJPEG(skin.image), 'image/jpeg', name), a = r.mesh.agreement;
    setDirection(r.direction); setLow(poor); agent(3, 'pronto', 'Cores das fotos coladas no modelo.'); agent(8, 'pronto', learn(won.current[0], won.current[1])); won.current = [0, 0];
    save(id, glb, r.mesh.size, `${number(r.mesh.indices.length / 3, 0)} triângulos. As fotos concordam em ${Math.round(a * 100)}% do contorno.`);
  };
  /** Só guarda a chave que o Hugging Face aceitou: chave errada viraria uso sem conta, sem ninguém perceber. */
  const keep = async () => {
    const k = (document.getElementById('chave') as HTMLInputElement).value.trim(); setError('');
    if (!k) { setKey(''); setKeyText(''); setWho(''); setAskKey(false); return; }
    if (!/^hf_\w{20,}$/.test(k)) { setError('Essa chave não parece completa. Ela começa com hf_.'); return; }
    setChecking(true);
    try { const a = await account(k); setKey(k); setKeyText(k); setAskKey(false); setWho(`Conta ${a.name} conectada.${a.left === null ? '' : a.left >= 240 ? ' A cota de hoje dá para a melhor IA.' : ` Restam ${Math.round(a.left)} s da cota de hoje.`}`); }
    catch (e) { setError((e as Error).message); } finally { setChecking(false); }
  };
  const empty = (i: number) => `Não achei o objeto na foto ${i + 1}. Toque em Corrigir o recorte ou remova a foto.`;
  /** O recorte de cada foto em PNG transparente, no tamanho original. Uma por vez, para caber na memória. */
  const save = (list: Shot[], how: 'salvar' | 'compartilhar' = 'salvar') => run(async () => {
    setSaved(''); setUnsaved('');
    const given = name.trim() === UNNAMED ? '' : name.trim(), title = (t: string) => (given ? `${given} ${t}` : t[0].toUpperCase() + t.slice(1));
    async function* files() {
      for (const [k, s] of list.entries()) { tick(how === 'salvar' ? `Salvando PNG ${k + 1} de ${list.length}` : 'Preparando o PNG', k / list.length); await rest(); yield { filename: fileName(title(`recorte ${shots.indexOf(s) + 1}`), 'png'), data: await cutPNG(s, Infinity) }; }
    }
    try {
      if (how === 'salvar') { const done = await saveImages(files(), list.length, fileName(title('recortes'), 'zip')); setSaved(done); }
      else for await (const f of files()) await shareFile(f.filename, f.data);
    } catch (e) { if (!stop.current) setUnsaved((e as Error)?.message || 'O PNG não foi salvo.'); }
  });
  /** A IA cria a forma. Se há fotos em volta, a equipe encaixa essa forma nelas e pinta com as cores de verdade. */
  const imagineAll = async (all: Shot[], chosen: Shot[]) => {
    agent(2, 'trabalha'); let r; try { r = await imagine(chosen, fast, tick); } catch (e) { if (e instanceof QuotaError) setAskKey(true); throw e; }
    agent(2, 'pronto', `Forma criada pela IA ${r.by}.`);
    let glb = r.glb, extra = 'O que as fotos não mostram, ela imaginou.';
    const alien = strangers(all), good = all.filter((s, i) => s.box && !alien.includes(i)), cm = parseFloat(form.current.height.replace(',', '.'));
    if (good.length < MIN) agent(3, 'aviso', `Fiquei com as cores da IA. Com ${MIN} fotos ou mais em volta, pinto com as fotos de verdade.`);
    else try {
      agent(5, 'trabalha'); const report = (lead: number, part: number) => async (f: number, s: string) => { tick(s, lead + f * part); await rest(); };
      const round = await reconstruct(good, { direction: 0, elevation: form.current.elevation, height: 1, resolution: 96, onProgress: report(0, 0.4) }), view = studyAngles(round.yaw, good.map((s) => all.indexOf(s) + 1)); agent(7, view.warn ? 'aviso' : 'pronto', view.text);
      const shape = await shapeOf(r.glb); agent(3, 'trabalha');
      const d = await dress(shape.positions, shape.indices, good, round.cams, { height: (cm > 0 ? cm : 10) / 100, size: fine ? 4096 : 2048, photo: (k) => fullPhoto(good[k]), onProgress: report(0.4, 0.55) });
      if (!d) { agent(5, 'aviso', 'A forma da IA não combinou com as fotos. Deixei como ela criou.'); agent(3, 'aviso', 'Fiquei com as cores da IA.'); }
      else {
        glb = writeGLB(d.mesh, await toJPEG(d.image), 'image/jpeg', form.current.name.trim() || UNNAMED); const pct = `${Math.round(d.mesh.agreement * 100)}%`;
        agent(5, 'pronto', `A forma da IA bate em ${pct} com o contorno das fotos.`); agent(3, 'pronto', `Pintado com ${good.length} fotos suas.`); extra = `Encaixei nas suas ${good.length} fotos (${pct} do contorno) e pintei com elas.`;
      }
    } catch (e) { if (stop.current) throw e; agent(5, 'aviso', 'Não consegui encaixar nas fotos. Deixei como a IA criou.'); agent(3, 'aviso', 'Fiquei com as cores da IA.'); }
    const id = newId(); setRound(true); setLow(false); setBuilt(id); setModel({ id, name: form.current.name.trim() || UNNAMED, glb, thumb: '', at: Date.now(), info: `Criado pela IA ${r.by} com ${chosen.length === 1 ? '1 foto' : `${chosen.length} fotos`}. ${extra}` });
    setPage('modelo');
  };
  /** A IA da nuvem: uma foto (a que está aberta) ou até 4 de lados diferentes. */
  const dream = () => run(async () => {
    const bad = pick.find((s) => !s.box); if (bad) throw new Error(empty(shots.indexOf(bad)));
    setTeam(newTeam()); agent(9, 'pronto', 'Ordem: criar com a IA da internet.'); await imagineAll(shots, pick);
  });
  const shown = async (m: Model, thumb: string) => { if (m.thumb) return; const full = { ...m, thumb }; setModel(full); try { await saveModel(full); await refresh(); } catch { setError('O modelo está pronto, mas não coube na lista deste navegador. Baixe o arquivo para não perder.'); } };
  const own = !!model && built === model.id; // só dá para refazer o modelo que saiu das fotos abertas agora

  const pickers = <>
    <input ref={photos} id="fotos" type="file" hidden multiple accept="image/*" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; send(f, page === 'inicio'); }} />
    <input ref={camera} type="file" hidden accept="image/*" capture="environment" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; send(f, page === 'inicio'); }} />
    <input ref={video} id="video" type="file" hidden accept="video/*" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; send(f, true); }} />
  </>;
  const alert = error && <p className="bad" role="alert">{error}</p>;

  return (
    <main data-page={page} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) send([...e.dataTransfer.files], page !== 'fotos'); }}>
      {pickers}
      {page === 'inicio' && <>
        <section className="hero">
          <div>
            <h1>{CLOUD ? 'Uma foto vira um modelo 3D' : 'Suas fotos viram um modelo 3D'}</h1>
            <p>{CLOUD ? 'Mande fotos ou capturas de tela. A IA tira o fundo e cria o objeto em 3D.' : 'Dê uma volta no objeto tirando de 16 a 24 fotos e mande todas de uma vez. A IA tira o fundo sozinha.'}</p>
            <div className="bar">{CLOUD && <button className="go" onClick={() => camera.current!.click()}>Tirar foto</button>}<button className={CLOUD ? '' : 'go'} onClick={() => photos.current!.click()}>{CLOUD ? 'Escolher fotos' : 'Enviar fotos'}</button><button onClick={() => video.current!.click()}>Enviar vídeo</button><button className="plain" onClick={example}>Ver exemplo</button></div>
            <label className="order" htmlFor="ordem">Sua ordem para a equipe<select id="ordem" value={goal} onChange={(e) => { const g = e.target.value as Goal; setGoal(g); try { localStorage.setItem('fotos3d.ordem2', g); } catch { /* só não lembra da próxima vez */ } }}><option value="auto">Automático</option><option value="pessoa">Modelar pessoa para jogo</option><option value="moto">Modelar moto para jogo</option>{CLOUD && <option value="ia">Criar com a IA da internet</option>}<option value="3d">Montar só com as fotos, no aparelho</option><option value="png">Só recortar em PNG</option></select></label>
            {goal === 'pessoa' && <p>Mande de 8 a 12 fotos em volta da pessoa: da cabeça aos pés, braços um pouco abertos e uma foto de frente com o rosto claro.</p>}
            {alert}
          </div>
          <Studio />
        </section>
        {models.length > 0 && <section className="mine">
          <h2>Meus modelos</h2>
          <ul>{models.map((m) => <li key={m.id}>
            <button className="card" onClick={() => { setModel(m); setLow(false); setError(''); setPage('modelo'); }}><img src={m.thumb} alt="" /><span>{m.name}</span></button>
            <button className="plain" onClick={async () => { if (asking !== m.id) { setAsking(m.id); return; } await deleteModel(m.id); setAsking(''); await refresh(); }}>{asking === m.id ? 'Apagar mesmo?' : 'Apagar'}</button>
          </li>)}</ul>
          <p>Ficam guardados só neste navegador. Baixe os que quiser manter.</p>
        </section>}
        <section className="how">
          {CLOUD && <h2>Para montar só com fotos, sem internet</h2>}
          <ul>
            <li><b>Moto para jogo</b>Uma foto bem de lado já basta. Outra de frente ou de trás acerta a largura.</li>
            <li><b>Volta completa</b>Espaços iguais entre as fotos, sempre na mesma altura e distância.</li>
            <li><b>Objeto inteiro na foto</b>Com luz boa e sem cortar as pontas. O fundo a IA tira.</li>
            <li><b>Lata, garrafa ou pote</b>Pode segurar na mão: 9 fotos girando já bastam.</li>
            <li><b>O que não sai bem</b>Vidro, cromado, espelho, peças muito finas e buracos.</li>
          </ul>
          <p>{CLOUD ? 'As fotos só saem do aparelho quando você toca em Criar com IA. Aí o objeto recortado vai para o Hugging Face, onde a IA roda.' : 'As fotos ficam no seu aparelho. Nada é enviado para fora.'}</p>
        </section>
      </>}

      {page === 'fotos' && <section className="work">
        <header><button className="plain" onClick={() => setPage('inicio')}>Início</button><h1>Confira o recorte</h1></header>
        <div>
          {shot ? <>
            {note && <p className="bad" role="alert">{note}</p>}
            {team && <details><summary>O que a equipe fez</summary><Team team={team} /></details>}
            <Preview shot={shot} label={`Foto ${shots.indexOf(shot) + 1}`} brush={brush} whole={whole} onPaint={() => update(shot.id, shot.tol)} />
            {lost >= 0 ? <p className="bad" role="alert">{empty(lost)}</p> : <p>{whole || brush ? 'A parte clara é o fundo que saiu.' : 'O xadrez é a parte transparente. Se sobrou fundo, toque em Corrigir o recorte.'}</p>}
            <div className="bar">
              <button disabled={!shot.box} onClick={() => void save([shot])}>Salvar PNG</button>
              {shots.length > 1 && <button disabled={!shots.some((s) => s.box)} onClick={() => void save(shots.filter((s) => s.box))}>Salvar todas ({shots.filter((s) => s.box).length})</button>}
              {isApp && <button disabled={!shot.box} onClick={() => void save([shot], 'compartilhar')}>Compartilhar PNG</button>}
              <button className="plain" onClick={() => setWhole(!whole)}>{whole ? 'Ver recorte' : 'Ver foto inteira'}</button>
            </div>
            {saved && <p role="status">{saved}</p>}{unsaved && <p className="bad" role="alert">{unsaved}</p>}
            <details open={!CLOUD} onToggle={(e) => { if (!e.currentTarget.open) setBrush(0); }}><summary>Corrigir o recorte</summary>
            <div className="bar">
              <button aria-pressed={brush === 1} onClick={() => setBrush(brush === 1 ? 0 : 1)}>Trazer de volta</button><button aria-pressed={brush === 2} onClick={() => setBrush(brush === 2 ? 0 : 2)}>Apagar</button>
              <button className="plain" onClick={() => { shot.fix.fill(0); update(shot.id, shot.ai ? 30 : autoTolerance(shot.dist, shot.w, shot.h)); }}>Desfazer ajustes</button>
            </div>
            <label className="line" htmlFor="tol">Tirar mais fundo<input id="tol" type="range" min={3} max={55} step={0.5} value={shot.tol} onChange={(e) => update(shot.id, Number(e.target.value))} /></label>
            {shots.length > 1 && <button className="plain" onClick={() => setShots(shots.map((x) => cut(x, shot.tol)))}>Usar ajuste em todas</button>}
            </details>
            <ol className="thumbs">{shots.map((s, i) => <li key={s.id}><button aria-label={`Foto ${i + 1}`} aria-pressed={s === shot} onClick={() => setCur(i)}><Thumb shot={s} />{i + 1}</button></li>)}</ol>
            <div className="bar">
              <button className="plain" onClick={() => { setShots(shots.filter((s) => s !== shot)); setCur(Math.max(0, cur - 1)); }}>Remover foto</button>
            </div>
          </> : <p>Nenhuma foto ainda.</p>}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (CLOUD) void dream(); else void build(direction); }}>
          {shots.length > 0 && <button type="button" onClick={() => void asPerson()}>É uma pessoa: modelar para jogo</button>}
          {shots.length > 0 && <button type="button" onClick={() => void asBike()}>É uma moto: modelar para jogo</button>}
          <label className="check" htmlFor="fino"><input id="fino" type="checkbox" checked={fine} onChange={(e) => setFine(e.target.checked)} />Mais detalhe (demora mais)</label>
          <label htmlFor="nome">Nome<input id="nome" value={name} onChange={(e) => setName(e.target.value)} /></label>
          {CLOUD && <>
            {shots.length > 1 && <label htmlFor="quantas">Fotos que a IA vai usar<select id="quantas" value={many ? 'v' : 'u'} onChange={(e) => setMany(e.target.value === 'v')}><option value="u">Só esta foto</option><option value="v">{`${Math.min(4, shots.length)} fotos de lados diferentes`}</option></select></label>}
            {four && <div role="group" aria-label="Fotos escolhidas">
              <p>{shots.length > 4 ? 'As marcadas vão para a IA, no máximo 4. Para trocar, toque numa marcada e depois em outra.' : 'As marcadas vão para a IA. Toque para tirar ou pôr.'}</p>
              <ol className="thumbs">{shots.map((s, i) => { const on = pick.includes(s); return <li key={s.id}><button type="button" aria-label={`Usar a foto ${i + 1}`} aria-pressed={on} disabled={!on && (pick.length > 3 || !s.box)} onClick={() => setChosen(on ? pick.filter((x) => x !== s).map((x) => x.id) : [...pick, s].map((x) => x.id))}><Thumb shot={s} />{i + 1}{on && ' ✓'}</button></li>; })}</ol>
            </div>}
            {key && !four && <label htmlFor="rapidez">Qualidade<select id="rapidez" value={fast ? 'r' : 'a'} onChange={(e) => setFast(e.target.value === 'r')}><option value="a">Alta</option><option value="r">Rápida, com menos detalhe</option></select></label>}
            <button className="go" disabled={!pick.length}>Criar com IA</button>
            {alert}
            <small>O objeto recortado é enviado ao Hugging Face, onde a IA roda. {key ? 'Usando a sua conta.' : 'Sem conta, a cota é bem pequena.'}</small>
            {who && <p role="status">{who}</p>}
            {!askKey ? <button type="button" className="plain" onClick={() => setAskKey(true)}>{key ? 'Trocar a chave da conta' : 'Usar minha conta grátis'}</button> : <fieldset>
              <legend>Sua conta do Hugging Face</legend>
              <p>Com a conta grátis a cota é maior e a IA usada é a melhor, a TRELLIS.2. Crie uma chave do tipo Read em <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noreferrer">huggingface.co/settings/tokens</a>, copie e cole aqui. Dá cerca de um modelo por dia na melhor IA. Ela fica só neste aparelho.</p>
              <label htmlFor="chave">Chave<input id="chave" type="password" autoComplete="off" placeholder="hf_" defaultValue={key} /></label>
              <button type="button" disabled={checking} onClick={() => void keep()}>{checking ? 'Conferindo' : 'Guardar chave'}</button>
            </fieldset>}
          </>}
          <details open={!CLOUD}><summary>{CLOUD ? 'Ou montar só com as fotos' : 'Ajustes'}</summary>
          {CLOUD && <>
            <p>Sem internet e sem imaginar nada. Precisa de {MIN} fotos ou mais em volta. É o melhor para lata, garrafa e pote com rótulo.</p>
          </>}
          {shots.length > 1 && <div role="group" aria-label="Ordem da foto"><b>Ordem da foto {shots.indexOf(shot) + 1}</b><div className="bar"><button type="button" disabled={cur === 0} onClick={() => move(-1)}>Mover antes</button><button type="button" disabled={cur >= shots.length - 1} onClick={() => move(1)}>Mover depois</button></div></div>}
          <label htmlFor="alt">Altura real, em cm<input id="alt" inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} /></label>
          <label htmlFor="ang">Onde estava a câmera<select id="ang" value={elevation} onChange={(e) => setElevation(e.target.value === 'auto' ? 'auto' : Number(e.target.value))}><option value="auto">Descobrir sozinho</option><option value={2}>Na altura do objeto</option><option value={8}>Um pouco acima</option><option value={20}>De cima, inclinada</option></select></label>
          {CLOUD && <button type="button" onClick={() => void build(direction)} disabled={shots.length < MIN}>{shots.length < MIN ? `Faltam ${MIN - shots.length} fotos` : 'Montar com as fotos'}</button>}
          </details>
          {!CLOUD && <button className="go" disabled={shots.length < MIN}>{shots.length < MIN ? `Faltam ${MIN - shots.length} fotos` : 'Criar modelo 3D'}</button>}
          <button type="button" onClick={() => photos.current!.click()}>Juntar mais fotos</button>
          {!CLOUD && alert}
        </form>
      </section>}

      {page === 'modelo' && model && <section className="result">
        <Stage key={model.at} glb={model.glb} onReady={(t) => void shown(model, t)} />
        <div className="info">
          <h1>{model.name}</h1><p>{model.info}</p>
          {saved && <p role="status">{saved}</p>}
          {unsaved && <p className="bad" role="alert">{unsaved}</p>}
          {own && team && <details><summary>O que a equipe fez</summary><Team team={team} /></details>}
          {low && <p className="bad">Isso é pouco. Confira o recorte e a ordem das fotos.</p>}
          {alert}
          <div className="bar">
            <button className="go" onClick={() => { setError(''); download(model.name, model.glb).then(setSaved).catch((e) => setError(e?.message || 'O arquivo não foi salvo.')); }}>Baixar .glb</button>
            {isApp && <button onClick={() => { setError(''); share(model.name, model.glb).catch((e) => setError(e?.message || 'Não consegui compartilhar.')); }}>Compartilhar</button>}
            {own && <>{!round && <button onClick={() => void build(direction === 1 ? -1 : 1)}>Saiu torto? Inverter a volta</button>}<button className="plain" onClick={() => { setError(''); setPage('fotos'); }}>Voltar às fotos</button></>}
            {own && <button className="plain" onClick={() => void save(shots)}>Salvar recortes em PNG</button>}
            <button className="plain" onClick={() => { setError(''); setPage('inicio'); }}>Início</button>
          </div>
        </div>
      </section>}

      {busy && <div className="wait"><div>{team && <Team team={team} />}<p role="status">{busy}</p><progress max={1} value={part} /><button onClick={() => { stop.current = true; setBusy('Cancelando'); }}>Cancelar</button></div></div>}
    </main>
  );
}

const STATE: Record<State, string> = { espera: 'Esperando', trabalha: 'Trabalhando', pronto: 'Pronto', aviso: 'Atenção' };
function Team({ team }: { team: Agent[] }) {
  return <ol className="team">{team.map((a) => <li key={a.id} data-state={a.state}><b>{a.id}</b><div><strong>{a.role}</strong><span>{a.text || STATE[a.state]}</span>{a.swaps.map((s) => <em key={s}>{s}</em>)}</div></li>)}</ol>;
}
function Stage({ glb, onReady }: { glb: ArrayBuffer; onReady: (thumb: string) => void }) {
  const r = useRef<HTMLCanvasElement>(null), [error, setError] = useState(''), view = useRef<Viewer | null>(null), [clips, setClips] = useState<string[]>([]), [clip, setClip] = useState(0), [face, setFace] = useState(false);
  useEffect(() => {
    let v: Viewer | null = null, on = true;
    try { v = view.current = new Viewer(r.current!, setError); v.show(glb).then(() => { if (on) { setClips(v!.clips); setClip(0); } if (on) onReady(v!.thumb()); }).catch((e) => setError((e as Error).message)); } catch (e) { setError((e as Error).message); }
    return () => { on = false; v?.dispose(); };
  }, [glb]);
  return <div className="stage"><canvas ref={r} tabIndex={0} aria-label="Modelo 3D. Arraste para girar, use dois dedos para aproximar." />{clips.length > 0 && <div className="moves" role="group" aria-label="Animação">{clips.map((c, i) => <button key={c} type="button" aria-pressed={i === clip} onClick={() => { setClip(i); view.current?.play(i); }}>{c[0].toUpperCase() + c.slice(1)}</button>)}<button type="button" onClick={() => { view.current?.close(!face); setFace(!face); }}>{face ? 'Ver corpo' : 'Ver rosto'}</button></div>}{error && <p className="bad" role="alert">{error}</p>}</div>;
}

/** O desenho da capa é a própria instrução: o celular dá a volta no objeto. */
function Studio() {
  const phones = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2 + 0.26; return { x: 300 + Math.cos(a) * 236, y: 318 + Math.sin(a) * 96, k: 0.8 + Math.sin(a) * 0.28, flip: Math.cos(a) }; }).sort((a, b) => a.y - b.y);
  const draw = (back: boolean) => phones.filter((p) => p.y < 318 === back).map((p) => <g key={p.x} transform={`translate(${p.x} ${p.y}) scale(${p.k}) skewY(${p.flip * -14})`} opacity={back ? 0.75 : 1}>
    <ellipse cx="0" cy="46" rx="22" ry="6" fill="var(--shade)" /><rect x="-19" y="-38" width="38" height="78" rx="8" fill="#2b0b16" /><rect x="-15" y="-33" width="30" height="68" rx="4" fill="#ffd9dd" />
    <path d="M-7 -4h11v13a4 4 0 0 1-4 4h-3a4 4 0 0 1-4-4z M5 -1h3a3 3 0 0 1 0 8h-3" fill="#1c3fd6" /></g>);
  return <svg viewBox="0 0 600 470" role="img" aria-label="Caneca sobre uma base, com celulares em volta mostrando as posições das fotos">
    <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stopColor="#4a6cff" /><stop offset=".55" stopColor="#1c3fd6" /><stop offset="1" stopColor="#102a9c" /></linearGradient></defs>
    <ellipse cx="300" cy="318" rx="236" ry="96" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeDasharray="3 11" strokeLinecap="round" opacity=".55" />
    {draw(true)}
    <path d="M168 318v20a132 46 0 0 0 264 0v-20z" fill="#d9c9c9" /><ellipse cx="300" cy="318" rx="132" ry="46" fill="#fff6f4" /><path d="M224 322a76 24 0 0 0 150 8l46 -12a122 42 0 0 0-60-30z" fill="#e3c9cb" />
    <path d="M372 178c62-14 82 26 70 66s-46 52-78 48l3-24c24 2 42-8 48-32s-8-38-41-32z" fill="#1732b4" />
    <path d="M222 146v150a78 27 0 0 0 156 0V146z" fill="url(#g)" /><ellipse cx="300" cy="146" rx="78" ry="26" fill="#5f7dff" /><ellipse cx="300" cy="149" rx="67" ry="20" fill="#0b1c66" /><path d="M238 158a67 20 0 0 0 124 0a72 16 0 0 0-124 0z" fill="#5a2b1c" />
    <path d="M240 184v104" stroke="#a9b9ff" strokeWidth="8" strokeLinecap="round" opacity=".7" />
    {draw(false)}
  </svg>;
}

/** A área do objeto com folga, sem passar da foto. */
function frame(s: Shot, spare = 0.06): Box {
  if (!s.box) return [0, 0, s.w, s.h];
  const [x, y, w, h] = s.box, m = Math.round(Math.max(w, h) * spare), x0 = Math.max(0, x - m), y0 = Math.max(0, y - m);
  return [x0, y0, Math.min(s.w, x + w + m) - x0, Math.min(s.h, y + h + m) - y0];
}
/** `faded`: o fundo tirado aparece apagado, em vez de transparente. */
function paint(cv: HTMLCanvasElement, s: Shot, [X, Y, W, H]: Box, step: number, faded: boolean) {
  const w = Math.max(1, Math.floor(W / step)), h = Math.max(1, Math.floor(H / step)), img = new ImageData(w, h); cv.width = w; cv.height = h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (Y + y * step) * s.w + X + x * step, o = (y * w + x) * 4, on = s.mask[i]; if (!on && !faded) continue;
    for (let c = 0; c < 3; c++) img.data[o + c] = on ? s.rgba[i * 4 + c] : [250, 214, 219][c] * 0.65 + s.rgba[i * 4 + c] * 0.35;
    img.data[o + 3] = 255;
  }
  cv.getContext('2d')!.putImageData(img, 0, 0);
}
function Thumb({ shot }: { shot: Shot }) { const r = useRef<HTMLCanvasElement>(null); useEffect(() => { const b = frame(shot); paint(r.current!, shot, b, Math.max(1, Math.floor(b[3] / 130)), !shot.box); }, [shot]); return <canvas ref={r} />; }
function Preview({ shot, label, brush, whole, onPaint }: { shot: Shot; label: string; brush: 0 | 1 | 2; whole: boolean; onPaint: () => void }) {
  const r = useRef<HTMLCanvasElement>(null), last = useRef<[number, number] | null>(null), faded = whole || !!brush || !shot.box;
  // Com o pincel na mão a área fica parada, e com mais folga para trazer pedaços de volta
  const box = useMemo<Box>(() => (whole ? [0, 0, shot.w, shot.h] : frame(shot, brush ? 0.25 : 0.06)), [shot.id, whole, !!brush, brush ? 0 : shot.mask]);
  useEffect(() => paint(r.current!, shot, box, 1, faded), [shot, box, faded]);
  const dab = (e: React.PointerEvent) => {
    if (!last.current || !brush) return;
    const b = r.current!.getBoundingClientRect(), [X, Y, W, H] = box, k = Math.max(W / b.width, H / b.height), R = Math.max(2, Math.max(W, H) * 0.028), ctx = r.current!.getContext('2d')!; // object-fit: contain, com sobra dos lados
    const x1 = X + W / 2 + (e.clientX - b.left - b.width / 2) * k, y1 = Y + H / 2 + (e.clientY - b.top - b.height / 2) * k, [x0, y0] = isNaN(last.current[0]) ? [x1, y1] : last.current, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (R / 2)) || 1;
    ctx.fillStyle = brush === 1 ? 'rgb(28 63 214 / .5)' : 'rgb(250 214 219 / .8)';
    for (let i = 1; i <= n; i++) { // liga os pontos: dedo rápido não deixa falhas
      const cx = x0 + ((x1 - x0) * i) / n, cy = y0 + ((y1 - y0) * i) / n;
      for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(shot.h, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(shot.w, cx + R); x++) if ((x - cx) ** 2 + (y - cy) ** 2 < R * R) shot.fix[y * shot.w + x] = brush;
      ctx.beginPath(); ctx.arc(cx - X, cy - Y, R, 0, 7); ctx.fill();
    }
    last.current = [x1, y1];
  };
  const end = () => { if (last.current) { last.current = null; onPaint(); } };
  return <canvas ref={r} role="img" aria-label={`${label}, ${faded ? 'com o fundo apagado' : 'recortada'}`} className="photo" data-faded={faded || undefined} data-brush={brush || undefined} onPointerDown={(e) => { if (!brush) return; last.current = [NaN, NaN]; e.currentTarget.setPointerCapture(e.pointerId); dab(e); }} onPointerMove={dab} onPointerUp={end} onPointerCancel={end} />;
}
