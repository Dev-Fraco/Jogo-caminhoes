/** Ícones de linha (SVG) do app do entregador. */
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  home: () => <svg viewBox="0 0 24 24" {...base}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></svg>,
  list: () => <svg viewBox="0 0 24 24" {...base}><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="3.5" cy="6" r="1" /><circle cx="3.5" cy="12" r="1" /><circle cx="3.5" cy="18" r="1" /></svg>,
  wallet: () => <svg viewBox="0 0 24 24" {...base}><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M3 10h18" /><circle cx="16.5" cy="15" r="1.2" /></svg>,
  user: () => <svg viewBox="0 0 24 24" {...base}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>,
  power: () => <svg viewBox="0 0 24 24" {...base}><path d="M12 3v9" /><path d="M6.3 6.8a8 8 0 1 0 11.4 0" /></svg>,
  nav: () => <svg viewBox="0 0 24 24" {...base}><path d="m3 11 18-8-8 18-2-8-8-2Z" /></svg>,
  waze: () => <svg viewBox="0 0 24 24" {...base}><path d="M5 15c-1.5-1-2-3-2-5a9 9 0 0 1 18 0c0 4-3 7-7 7h-3" /><circle cx="8" cy="19" r="2" /><circle cx="17" cy="18" r="2" /><circle cx="9.5" cy="9" r=".6" /><circle cx="14.5" cy="9" r=".6" /><path d="M9.5 12.5c1.4 1 3.6 1 5 0" /></svg>,
  chat: () => <svg viewBox="0 0 24 24" {...base}><path d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.4A8 8 0 1 1 21 12Z" /></svg>,
  phone: () => <svg viewBox="0 0 24 24" {...base}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" /></svg>,
  alert: () => <svg viewBox="0 0 24 24" {...base}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17.5v.5" /></svg>,
  check: () => <svg viewBox="0 0 24 24" {...base}><path d="m5 12 5 5 9-10" /></svg>,
  store: () => <svg viewBox="0 0 24 24" {...base}><path d="M4 9 5.5 4h13L20 9" /><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5 11v9h14v-9" /></svg>,
  pin: () => <svg viewBox="0 0 24 24" {...base}><path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></svg>,
  cash: () => <svg viewBox="0 0 24 24" {...base}><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 9.5v5M18 9.5v5" /></svg>,
  chevron: () => <svg viewBox="0 0 24 24" {...base}><path d="m9 6 6 6-6 6" /></svg>,
  route: () => <svg viewBox="0 0 24 24" {...base}><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M8 19h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7" /></svg>,
  clock: () => <svg viewBox="0 0 24 24" {...base}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  star: () => <svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.8 6.6 19.6l1.1-6L3.2 9.4l6.1-.8L12 3Z" /></svg>,
  x: () => <svg viewBox="0 0 24 24" {...base}><path d="M6 6l12 12M18 6 6 18" /></svg>,
  back: () => <svg viewBox="0 0 24 24" {...base}><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></svg>,
  logout: () => <svg viewBox="0 0 24 24" {...base}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="m10 17-5-5 5-5M5 12h11" /></svg>,
  bike: () => <svg viewBox="0 0 24 24" {...base}><circle cx="5.5" cy="17" r="3.5" /><circle cx="18.5" cy="17" r="3.5" /><path d="M8 17h6l-3-7h4l3.5 7M11 10l-1.5-3H7" /></svg>,
};
