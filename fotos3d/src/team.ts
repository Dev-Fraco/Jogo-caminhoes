import type { Photo } from '../../motor/src/scan/mask';

/**
 * A equipe do app. Cada agente é uma parte de verdade do trabalho: quem faz, quem mede e troca o método que saiu ruim,
 * quem confere o resultado pronto e quem estuda as fotos e guarda o que costuma dar certo. Tudo no aparelho.
 */
export type State = 'espera' | 'trabalha' | 'pronto' | 'aviso';
export interface Agent { id: number; role: string; state: State; text: string; /** quem saiu e quem entrou no lugar */ swaps: string[] }
const ROLES: [number, string][] = [[9, 'Gerente geral'], [6, 'Estuda as fotos'], [1, 'Recorta o objeto'], [4, 'Gerente, avalia o recorte'], [2, 'Monta o 3D'], [7, 'Estuda os ângulos'], [3, 'Pinta o modelo'], [5, 'Supervisor, confere o modelo'], [8, 'Aprende com cada trabalho']];
export const newTeam = (): Agent[] => ROLES.map(([id, role]) => ({ id, role, state: 'espera', text: '', swaps: [] }));

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;
const list = (v: number[]) => (v.length > 1 ? `${v.slice(0, -1).join(', ')} e ${v[v.length - 1]}` : String(v[0]));

/** Nitidez: quanto a foto muda de um ponto para o vizinho nos lugares mais marcados. Foto tremida quase não muda. */
export function sharpness({ w, h, rgba }: Photo): number {
  const g = (i: number) => rgba[i * 4] * 0.3 + rgba[i * 4 + 1] * 0.59 + rgba[i * 4 + 2] * 0.11, hist = new Uint32Array(256); let n = 0;
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) { const i = y * w + x; hist[Math.min(255, Math.abs(4 * g(i) - g(i - 1) - g(i + 1) - g(i - w) - g(i + w))) | 0]++; n++; }
  let left = n * 0.01, v = 255; while (v > 0 && (left -= hist[v]) > 0) v--;
  return v;
}
/** Agente 6: o que há de errado com as fotos antes de começar. */
export function studyPhotos(photos: Photo[], first = 0): { text: string; warn: boolean } {
  const sharp = photos.map(sharpness), mid = middle(sharp), light = photos.map((p) => { let s = 0, n = 0; for (let i = 0; i < p.rgba.length; i += 64) { s += p.rgba[i] + p.rgba[i + 1] + p.rgba[i + 2]; n += 3; } return s / n; });
  const at = (f: (i: number) => boolean) => photos.map((_, i) => i).filter(f).map((i) => i + 1 + first), blur = at((i) => light[i] >= 35 && (sharp[i] < 5 || (photos.length > 2 && sharp[i] < mid * 0.35))), dark = at((i) => light[i] < 35);
  const out = [blur.length && `${blur.length > 1 ? 'Fotos tremidas' : 'Foto tremida'}: ${list(blur)}.`, dark.length && `${dark.length > 1 ? 'Fotos escuras' : 'Foto escura'}: ${list(dark)}.`].filter(Boolean);
  return { text: out.join(' ') || `${many(photos.length, 'foto boa', 'fotos boas')} para trabalhar.`, warn: !!out.length };
}

export interface Look { area: number; edge: number; pieces: number }
/** Medidas de um recorte: quanto ocupa, quanto encosta na borda da foto e em quantos pedaços soltos está. */
export function measure(mask: Uint8Array, w: number, h: number): Look {
  let area = 0, edge = 0; const seen = new Uint8Array(mask.length), stack: number[] = [], sizes: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue; area++; const X = i % w, Y = (i / w) | 0; if (X < 2 || Y < 2 || X > w - 3 || Y > h - 3) edge++;
    if (seen[i]) continue; let n = 0; seen[i] = 1; stack.push(i);
    while (stack.length) { const j = stack.pop()!, x = j % w; n++; for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < mask.length && mask[k] && !seen[k]) { seen[k] = 1; stack.push(k); } }
    sizes.push(n);
  }
  return { area: area / mask.length, edge: edge / (4 * (w + h)), pieces: sizes.filter((n) => n > area * 0.05).length };
}
/** Agente 4: nota de 0 a 1 para um recorte, comparado com o tamanho comum do objeto nas outras fotos (0 = sem comparação). */
export function grade(l: Look, usual = 0): { score: number; why: string } {
  if (l.area < 0.003) return { score: 0, why: 'o objeto sumiu' };
  if (l.area > 0.92) return { score: 0, why: 'ficou o fundo inteiro' };
  let score = 1, why = ''; const drop = (by: number, text: string) => { if (by > 0.05) { score -= by; why ||= text; } };
  drop(Math.min(0.7, Math.max(0, l.edge - 0.12) * 2.5), 'sobrou fundo na borda');
  if (usual) { const r = l.area / usual; drop(r > 3.2 ? 0.6 : 0, 'ficou bem maior que nas outras fotos'); drop(r < 0.25 ? 0.6 : 0, 'ficou bem menor que nas outras fotos'); }
  drop(Math.min(0.5, Math.max(0, l.pieces - 3) * 0.12), 'saiu em pedaços');
  return { score: Math.max(0, score), why };
}
/** Agente 4: fotos de outro objeto no meio das certas, pela mistura de cores. Medido: as certas diferem até 0,35 entre si; a intrusa, 0,85. */
export function strangers(shots: (Photo & { mask: Uint8Array })[]): number[] {
  if (shots.length < 4) return [];
  const H = shots.map(({ rgba, mask }) => {
    const h = new Float32Array(256), slot = (v: number) => Math.max(0, Math.min(7, Math.floor((v - 0.33) * 12 + 4))); let n = 0;
    for (let i = 0; i < mask.length; i += 3) if (mask[i]) { const r = rgba[i * 4], g = rgba[i * 4 + 1], s = r + g + rgba[i * 4 + 2] + 1; h[(slot(r / s) * 8 + slot(g / s)) * 4 + Math.min(3, Math.floor((s / 766) * 4))]++; n++; }
    return h.map((v) => v / Math.max(1, n));
  });
  return H.map((a, i) => [i, middle(H.filter((_, j) => j !== i).map((b) => { let same = 0; for (let k = 0; k < 256; k++) same += Math.min(a[k], b[k]); return 1 - same; }))]).filter(([, d]) => d > 0.6).map(([i]) => i);
}
export const GOOD = 0.6;
export const usual = (l: Look[]) => (l.length > 2 ? middle(l.map((x) => x.area)) : 0);

/** Agente 7: onde a volta ficou com um vão grande entre uma foto e outra. */
export function studyAngles(yaw: number[], names = yaw.map((_, i) => i + 1)): { text: string; warn: boolean } {
  const s = yaw.map((a, i) => ({ a: ((a % 360) + 360) % 360, i: names[i] })).sort((p, q) => p.a - q.a), gaps = s.map((p, k) => { const q = s[(k + 1) % s.length]; return { gap: (q.a - p.a + 360) % 360, from: p.i, to: q.i }; }), worst = gaps.reduce((a, b) => (b.gap > a.gap ? b : a));
  return worst.gap > 75 ? { text: `Vão de ${Math.round(worst.gap)} graus entre as fotos ${worst.from} e ${worst.to}. Uma foto ali melhora o modelo.`, warn: true } : { text: `Volta bem coberta. Maior vão: ${Math.round(worst.gap)} graus.`, warn: false };
}
/** Agente 5: as até duas fotos que mais discordam do modelo pronto, se alguma destoa de verdade. */
export function suspects(each: number[]): number[] {
  const mid = middle(each);
  return each.map((_, i) => i).filter((i) => each[i] < 0.93 && each[i] < mid - 0.03).sort((a, b) => each[a] - each[b]).slice(0, 2);
}

/** Agente 8: aprende qual jeito de recortar costuma ganhar com quem usa este aparelho. */
const KEY = 'fotos3d.aprendeu';
interface Lesson { jobs: number; ai: number; color: number }
export const lessons = (): Lesson => { const none = { jobs: 0, ai: 0, color: 0 }; try { return { ...none, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return none; } };
/** O substituto já ganhou muitas vezes aqui: vale comparar os dois em toda foto, e não só quando o primeiro vai mal. */
export const rivalry = (l = lessons()) => l.color >= 3 && l.color > l.ai * 0.2;
export function learn(ai: number, color: number): string {
  const l = lessons(); l.jobs++; l.ai += ai; l.color += color;
  try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* sem armazenamento: trabalha igual, só não lembra */ }
  return `${many(l.jobs, 'trabalho feito', 'trabalhos feitos')}. ${rivalry(l) ? 'O recorte por cor vai bem com as suas fotos: agora comparo os dois jeitos sempre.' : 'A IA segue como primeira escolha para recortar.'}`;
}
