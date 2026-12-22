/** Formatação pt-BR de grandezas. Escolhe a unidade pela escala. */
import { AU, C, KPC, LY, MPC } from '../core/constants.js';

const nf = (x, d) => x.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const digits = (x) => (Math.abs(x) >= 100 ? 0 : Math.abs(x) >= 10 ? 1 : 2);

export function formatDistance(m) {
  if (!Number.isFinite(m)) return '—';
  const a = Math.abs(m);
  if (a < 1000) return `${nf(m, 0)} m`;
  if (a < 1e6) return `${nf(m / 1e3, digits(m / 1e3))} km`;
  if (a < 1e10) return `${nf(m / 1e3, 0)} km`;
  if (a < 0.1 * LY) return `${nf(m / AU, a < 10 * AU ? 3 : 1)} UA`;
  if (a < KPC) return `${nf(m / LY, digits(m / LY))} al`;
  if (a < MPC) return `${nf(m / KPC, digits(m / KPC))} kpc`;
  return `${nf(m / MPC, digits(m / MPC))} Mpc`;
}
export function formatSpeed(v) {
  const a = Math.abs(v);
  if (a < 1000) return `${nf(v, a < 10 ? 1 : 0)} m/s`;
  if (a < 0.01 * C) return `${nf(v / 1e3, digits(v / 1e3))} km/s`;
  const b = v / C;
  if (b >= 1) return `${nf(b, 2)} c`;              // só a dobra (ficção) chega aqui
  // Perto de c, mostra casas suficientes para nunca exibir "1,000 c".
  const d = b < 0.99 ? 3 : Math.min(9, Math.ceil(-Math.log10(1 - b)) + 1);
  return `${nf(Math.floor(b * 10 ** d) / 10 ** d, d)} c`;
}
export function formatDuration(s) {
  if (!Number.isFinite(s)) return '—';
  if (s < 10) return `${nf(s, 1)} s`;
  if (s < 60) return `${nf(s, 0)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, '0')} s`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
  if (s < 86400 * 730) return `${nf(s / 86400, 1)} dias`;
  return `${nf(s / (86400 * 365.25), 1)} anos`;
}
export function formatLatLon({ lat, lon }) {
  return `${nf(Math.abs(lat), 3)}° ${lat < 0 ? 'S' : 'N'}  ${nf(Math.abs(lon), 3)}° ${lon < 0 ? 'O' : 'L'}`;
}
export const formatNumber = nf;

/** Distância em anos-luz, por extenso nas escalas grandes. */
export function formatLightYears(d) {
  const y = d / 9_460_730_472_580_800;
  return y >= 1e9 ? `${formatNumber(y / 1e9, 1)} bilhões de anos-luz` : y >= 1e6 ? `${formatNumber(y / 1e6, y < 1e8 ? 1 : 0)} milhões de anos-luz` : `${formatNumber(y, y < 100 ? 1 : 0)} anos-luz`;
}
