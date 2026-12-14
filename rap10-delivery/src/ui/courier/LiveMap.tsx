import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { LatLng } from '../../geocode';
import { MAP_BG } from './mapArt';

/**
 * Mapa real (OpenStreetMap, estilo escuro do OpenFreeMap — grátis, sem chave e liberado para uso comercial).
 * Sem internet ou sem suporte a WebGL, aparece o fundo ilustrado no lugar.
 */
const STYLE = 'https://tiles.openfreemap.org/styles/dark';

export type PinKind = 'me' | 'me-off' | 'store' | 'store-sm' | 'drop' | 'drop-done';
export interface Pin extends LatLng { id: string; kind: PinKind; label?: string }

const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const STORE = svg('<path d="M4 9 5.5 4h13L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5 11v9h14v-9"/>');
const FLAG = svg('<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>');
const CHECK = svg('<path d="m5 12 5 5 9-10"/>');

function pinElement(p: Pin): HTMLElement {
  const el = document.createElement('div');
  apply(el, p);
  return el;
}
function apply(el: HTMLElement, p: Pin) {
  const key = `${p.kind}|${p.label ?? ''}`;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  if (p.kind === 'me' || p.kind === 'me-off') {
    el.className = `mk-me ${p.kind === 'me' ? 'on' : ''}`;
    el.innerHTML = '<i></i><i></i><b></b>';
  } else if (p.kind === 'store-sm') {
    el.className = 'mk-dot';
    el.innerHTML = STORE;
  } else {
    el.className = `mk-pin ${p.kind}`;
    el.innerHTML = `<span>${p.kind === 'store' ? STORE : p.kind === 'drop-done' ? CHECK : p.label ? `<b>${p.label}</b>` : FLAG}</span>`;
  }
}

/** Cores do mapa escuro ajustadas para as ruas aparecerem bem no sol (e combinarem com o app). */
const PAINT: [string, string, string][] = [
  ['background', 'background-color', '#0d0f13'],
  ['water', 'fill-color', '#0e1a29'],
  ['waterway', 'line-color', '#0e1a29'],
  ['landuse_residential', 'fill-color', '#101217'],
  ['landcover_wood', 'fill-color', '#0e1611'],
  ['landuse_park', 'fill-color', '#0e1611'],
  ['building', 'fill-color', '#181a20'],
  ['highway_path', 'line-color', '#1d2027'],
  ['highway_minor', 'line-color', '#2a2e37'],
  ['highway_major_casing', 'line-color', '#3d424e'],
  ['highway_major_inner', 'line-color', '#30343e'],
  ['highway_major_subtle', 'line-color', '#30343e'],
  ['highway_motorway_casing', 'line-color', '#4a4f5c'],
  ['highway_name_other', 'text-color', '#8c919c'],
  ['place_suburb', 'text-color', '#a3a8b3'],
  ['place_other', 'text-color', '#a3a8b3'],
  ['place_village', 'text-color', '#a3a8b3'],
  ['place_town', 'text-color', '#c3c7cf'],
  ['place_city', 'text-color', '#c3c7cf'],
];
function tune(m: maplibregl.Map) {
  for (const [layer, prop, value] of PAINT) {
    try {
      if (m.getLayer(layer)) m.setPaintProperty(layer, prop, value);
    } catch {
      /* camada mudou no estilo: ignora */
    }
  }
}

export function LiveMap({ pins, center, zoom = 14.5, fit = true, padding = 60, className = '' }: {
  pins: Pin[];
  center: LatLng;
  zoom?: number;
  fit?: boolean;
  padding?: number | { top: number; bottom: number; left: number; right: number };
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, { m: maplibregl.Marker; el: HTMLElement }>());

  useEffect(() => {
    if (!box.current) return;
    try {
      const m = new maplibregl.Map({
        container: box.current,
        style: STYLE,
        center: [center.lng, center.lat],
        zoom,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
        fadeDuration: 0,
      });
      m.touchZoomRotate.disableRotation();
      m.on('style.load', () => tune(m));
      m.on('load', () => box.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
      map.current = m;
    } catch {
      map.current = null; // sem WebGL: fica o fundo ilustrado
    }
    const ms = markers.current;
    return () => {
      map.current?.remove();
      map.current = null;
      ms.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sig = JSON.stringify(pins.map((p) => [p.id, p.kind, p.label, p.lat.toFixed(5), p.lng.toFixed(5)]));
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set<string>();
    for (const p of pins) {
      seen.add(p.id);
      const cur = markers.current.get(p.id);
      if (cur) {
        cur.m.setLngLat([p.lng, p.lat]);
        apply(cur.el, p);
      } else {
        const el = pinElement(p);
        const mk = new maplibregl.Marker({ element: el, anchor: p.kind.startsWith('me') || p.kind === 'store-sm' ? 'center' : 'bottom' }).setLngLat([p.lng, p.lat]).addTo(m);
        markers.current.set(p.id, { m: mk, el });
      }
    }
    for (const [id, { m: mk }] of markers.current) if (!seen.has(id)) { mk.remove(); markers.current.delete(id); }

    const main = pins.filter((p) => p.kind !== 'store-sm');
    if (fit && main.length > 1) {
      const b = new maplibregl.LngLatBounds();
      main.forEach((p) => b.extend([p.lng, p.lat]));
      m.fitBounds(b, { padding, maxZoom: 16, duration: 700 });
    } else {
      const c = main[0] ?? center;
      m.easeTo({ center: [c.lng, c.lat], zoom, padding: typeof padding === 'number' ? { top: padding, bottom: padding, left: padding, right: padding } : padding, duration: 700 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, center.lat, center.lng]);

  return <div ref={box} className={`cx-map ${className}`} style={{ backgroundImage: MAP_BG }} />;
}
