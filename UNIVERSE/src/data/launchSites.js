/** Locais reais de lançamento (coordenadas geodésicas publicadas, graus; elevation: metros, lida dos blocos de relevo). */
export const LAUNCH_SITES = Object.freeze({
  alcantara: Object.freeze({ id: 'alcantara', name: 'Centro de Lançamento de Alcântara', bodyId: 'earth',
    lat: -2.373, lon: -44.396, heading: 90, elevation: 43 }),
  kennedy: Object.freeze({ id: 'kennedy', name: 'Centro Espacial Kennedy, LC-39A', bodyId: 'earth',
    lat: 28.6083, lon: -80.6041, heading: 90, elevation: 4 }),
});
export const DEFAULT_SITE = LAUNCH_SITES.alcantara;
