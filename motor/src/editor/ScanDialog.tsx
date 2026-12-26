import { useEffect, useRef, useState } from 'react';
import { MAX_PHOTOS, drawAtlas, readPhotos, readVideo, samplePhotos } from '../scan/capture';
import { autoTolerance, backgroundDistance, buildMask, type Photo } from '../scan/mask';
import { reconstruct, writeGLB } from '../scan/reconstruct';
import { Icon } from './Icon';
import { exportFile } from './storage';
import { editor } from './store';

interface Shot extends Photo { id: number; dist: Float32Array; fix: Uint8Array; tol: number; mask: Uint8Array }
let nextId = 1;

/** Várias fotos do mesmo objeto -> modelo 3D na cena. */
export function ScanDialog({ onClose }: { onClose: () => void }) {
  const [shots, setShots] = useState<Shot[]>([]), [cur, setCur] = useState(0), [busy, setBusy] = useState(''), [error, setError] = useState('');
  const [brush, setBrush] = useState<0 | 1 | 2>(0), [direction, setDirection] = useState<1 | -1>(1), [elevation, setElevation] = useState(8), [height, setHeight] = useState('1'), [fine, setFine] = useState(false), [name, setName] = useState('Objeto escaneado');
  const [done, setDone] = useState<{ glb: ArrayBuffer; text: string; low: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null), photos = useRef<HTMLInputElement>(null), video = useRef<HTMLInputElement>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; box.current?.focus(); return () => { alive.current = false; }; }, []);
  const shot = shots[Math.min(cur, shots.length - 1)];

  const run = async (f: () => Promise<void>) => { setError(''); setBusy('Preparando'); try { await f(); } catch (e) { if (alive.current) setError((e as Error).message); } finally { if (alive.current) setBusy(''); } };
  const add = (get: () => Promise<Photo[]>, replace = false) => run(async () => {
    const list = await get(), out: Shot[] = [];
    for (const [i, p] of list.entries()) {
      if (!alive.current) return;
      setBusy(`Recortando o objeto, foto ${i + 1} de ${list.length}`); await new Promise((r) => setTimeout(r));
      const dist = backgroundDistance(p), tol = autoTolerance(dist, p.w, p.h); out.push({ ...p, id: nextId++, dist, fix: new Uint8Array(p.w * p.h), tol, mask: buildMask(dist, p.w, p.h, tol) });
    }
    setShots((s) => [...(replace ? [] : s), ...out].slice(0, MAX_PHOTOS)); setDone(null); if (replace) setCur(0);
  });
  const update = (id: number, tol: number) => { setDone(null); setShots((s) => s.map((x) => (x.id === id ? { ...x, tol, mask: buildMask(x.dist, x.w, x.h, tol, x.fix) } : x))); };
  const move = (d: number) => { const j = cur + d; if (j < 0 || j >= shots.length) return; const s = [...shots]; [s[cur], s[j]] = [s[j], s[cur]]; setShots(s); setCur(j); setDone(null); };

  const build = () => run(async () => {
    const h = parseFloat(height.replace(',', '.'));
    if (!(h > 0 && h < 1000)) throw new Error('Informe a altura real do objeto em metros.');
    const r = await reconstruct(shots, { direction, elevation, height: h, resolution: fine ? 128 : 88, onProgress: async (f, s) => { if (!alive.current) throw new Error('Cancelado'); setBusy(`${s}, ${Math.round(f * 100)}%`); await new Promise((x) => setTimeout(x)); } });
    setBusy('Montando a textura'); await new Promise((x) => setTimeout(x));
    const glb = writeGLB(r.mesh, await drawAtlas(shots, r.nearest, r.tiles, r.atlas), 'image/jpeg', name), a = r.mesh.agreement;
    if (!alive.current) return;
    const id = await editor.importFile(new File([glb], `${name.trim() || 'Objeto'}.glb`)), asset = editor.engine.assets.list.find((x) => x.id === id);
    if (!asset) throw new Error('O modelo foi criado, mas não entrou no projeto.');
    editor.place(asset); editor.focus(); editor.toast = null; editor.notify();
    setDone({ glb, low: a < 0.85, text: `${(r.mesh.indices.length / 3).toLocaleString('pt-BR')} triângulos, ${r.mesh.size.map((v) => v.toFixed(2).replace('.', ',')).join(' x ')} m. As fotos concordam em ${Math.round(a * 100)}% do contorno.` });
  });

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Fotos para 3D" tabIndex={-1} ref={box} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onClose(); }}>
      <header><h2>Fotos para 3D</h2><button aria-label="Fechar" onClick={onClose}><Icon name="x" /></button></header>
      <div className="scan" aria-busy={!!busy}>
        <section className="shots">
          {!shots.length && <div className="tips">
            <p>Dê uma volta completa no objeto e fotografe de lugares igualmente espaçados: 16 a 24 fotos, mínimo de 6.</p>
            <ul><li>Fique sempre na mesma altura e distância.</li><li>Mostre o objeto inteiro, com um fundo liso de outra cor.</li><li>Objeto pequeno: deixe a câmera parada e gire o objeto.</li><li>Evite vidro, cromado, espelho e peças muito finas.</li></ul>
          </div>}
          {shot && <Preview shot={shot} brush={brush} onPaint={() => update(shot.id, shot.tol)} />}
          {shot && <>
            <div className="bar">
              <button aria-pressed={brush === 1} onClick={() => setBrush(brush === 1 ? 0 : 1)}>Pintar objeto</button><button aria-pressed={brush === 2} onClick={() => setBrush(brush === 2 ? 0 : 2)}>Apagar fundo</button>
              <button onClick={() => { shot.fix.fill(0); update(shot.id, autoTolerance(shot.dist, shot.w, shot.h)); }}>Refazer</button>
            </div>
            <div className="field"><label htmlFor="tol">Tirar mais fundo</label><div><input id="tol" type="range" min={3} max={60} step={0.5} value={shot.tol} onChange={(e) => update(shot.id, Number(e.target.value))} /><button onClick={() => setShots(shots.map((x) => ({ ...x, tol: shot.tol, mask: buildMask(x.dist, x.w, x.h, shot.tol, x.fix) })))}>Usar em todas</button></div></div>
            <ol className="thumbs">{shots.map((s, i) => <li key={s.id}><button aria-label={`Foto ${i + 1}`} aria-pressed={s === shot} onClick={() => setCur(i)}><Thumb shot={s} /><span>{i + 1}</span></button></li>)}</ol>
            <div className="bar"><button disabled={cur === 0} onClick={() => move(-1)}>Mover antes</button><button disabled={cur >= shots.length - 1} onClick={() => move(1)}>Mover depois</button><button onClick={() => { setShots(shots.filter((s) => s !== shot)); setCur(Math.max(0, cur - 1)); setDone(null); }}>Remover foto</button></div>
          </>}
        </section>
        <section className="setup">
          <div className="bar">
            <button className={shots.length ? '' : 'go'} disabled={!!busy} onClick={() => photos.current!.click()}>{shots.length ? 'Mais fotos' : 'Enviar fotos'}</button>
            <button disabled={!!busy} onClick={() => video.current!.click()}>Enviar vídeo</button>
            <button disabled={!!busy} onClick={() => add(() => samplePhotos(setBusy), true)}>Ver exemplo</button>
          </div>
          <input ref={photos} id="scan-fotos" type="file" hidden multiple accept="image/*" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void add(() => readPhotos(f, setBusy)); }} />
          <input ref={video} id="scan-video" type="file" hidden accept="video/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void add(() => readVideo(f, 24, setBusy), true); }} />
          <div className="fields">
            <div className="field"><label htmlFor="s-nome">Nome</label><div><input id="s-nome" value={name} onChange={(e) => setName(e.target.value)} /></div></div>
            <div className="field"><label htmlFor="s-alt">Altura real (m)</label><div><input id="s-alt" value={height} onChange={(e) => setHeight(e.target.value)} /></div></div>
            <div className="field"><label htmlFor="s-dir">Volta feita</label><div><select id="s-dir" value={direction} onChange={(e) => setDirection(Number(e.target.value) as 1 | -1)}><option value={1}>Andei para a direita</option><option value={-1}>Andei para a esquerda</option></select></div></div>
            <div className="field"><label htmlFor="s-ang">Câmera</label><div><select id="s-ang" value={elevation} onChange={(e) => setElevation(Number(e.target.value))}><option value={2}>Na altura do objeto</option><option value={8}>Um pouco acima</option><option value={20}>De cima, inclinada</option></select></div></div>
            <div className="field"><label htmlFor="s-fino">Mais detalhe (demora mais)</label><div><input id="s-fino" type="checkbox" checked={fine} onChange={(e) => setFine(e.target.checked)} /></div></div>
          </div>
          <p className="empty">Na altura do objeto a forma sai mais fiel. Se foi o objeto que girou, a volta é ao contrário: girou para a direita, escolha esquerda. Se a imagem sair espelhada, troque esta opção.</p>
          <button className="go wide" disabled={!!busy || shots.length < 6} onClick={build}>{shots.length && shots.length < 6 ? `Faltam ${6 - shots.length} fotos` : 'Criar modelo 3D'}</button>
          <p className="state" role="status">{busy}</p>
          {error && <p className="bad" role="alert">{error}</p>}
          {done && <div className="done"><p><b>Pronto, o modelo já está na cena.</b> {done.text}</p>{done.low && <p>Isso é pouco. Confira os recortes, a ordem das fotos e a direção da volta.</p>}
            <div className="bar"><button className="go" onClick={onClose}>Ver na cena</button><button onClick={async () => { try { if (!(await exportFile(`${name}.glb`, new Blob([done.glb], { type: 'model/gltf-binary' })))) setError('Este visualizador não permite baixar arquivos.'); } catch { setError('O arquivo não foi salvo.'); } }}>Baixar .glb</button></div></div>}
        </section>
      </div>
    </div>
  );
}

function paint(cv: HTMLCanvasElement, s: Shot, step: number) {
  const w = Math.floor(s.w / step), h = Math.floor(s.h / step); cv.width = w; cv.height = h;
  const img = new ImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * step * s.w + x * step, o = (y * w + x) * 4, on = s.mask[i]; img.data[o] = on ? s.rgba[i * 4] : 24 + s.rgba[i * 4] * 0.16; img.data[o + 1] = on ? s.rgba[i * 4 + 1] : 22 + s.rgba[i * 4 + 1] * 0.16; img.data[o + 2] = on ? s.rgba[i * 4 + 2] : 24 + s.rgba[i * 4 + 2] * 0.16; img.data[o + 3] = 255; }
  cv.getContext('2d')!.putImageData(img, 0, 0);
}
function Thumb({ shot }: { shot: Shot }) { const r = useRef<HTMLCanvasElement>(null); useEffect(() => paint(r.current!, shot, 5), [shot]); return <canvas ref={r} />; }
function Preview({ shot, brush, onPaint }: { shot: Shot; brush: 0 | 1 | 2; onPaint: () => void }) {
  const r = useRef<HTMLCanvasElement>(null), on = useRef(false);
  useEffect(() => paint(r.current!, shot, 1), [shot]);
  const dab = (e: React.PointerEvent) => {
    if (!on.current || !brush) return;
    const b = r.current!.getBoundingClientRect(), k = shot.w / b.width, cx = (e.clientX - b.left) * k, cy = (e.clientY - b.top) * k, R = 11 * k, ctx = r.current!.getContext('2d')!;
    for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(shot.h, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(shot.w, cx + R); x++) if ((x - cx) ** 2 + (y - cy) ** 2 < R * R) shot.fix[y * shot.w + x] = brush;
    ctx.fillStyle = brush === 1 ? 'rgb(255 255 255 / .5)' : 'rgb(255 92 51 / .5)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
  };
  return <canvas ref={r} className="photo" data-brush={brush || undefined} onPointerDown={(e) => { if (!brush) return; on.current = true; e.currentTarget.setPointerCapture(e.pointerId); dab(e); }} onPointerMove={dab} onPointerUp={() => { if (on.current) { on.current = false; onPaint(); } }} onPointerCancel={() => { on.current = false; onPaint(); }} />;
}
