/** Põe um carro parado em (s, lateral), assentado na inclinação do piso. */
export function placeOnTrack(vehicle, track, s, lateral) {
  const f = track.point(s, lateral);
  const across = (track.roadHeight(s, lateral + 0.8) - track.roadHeight(s, lateral - 0.8)) / 1.6;
  const along = (track.roadHeight(s + 1.7, lateral) - track.roadHeight(s - 1.7, lateral)) / 3.4;
  // Normal do piso: perpendicular às direções "frente" e "esquerda" (tz, -tx).
  const n = [-(f.tx * along + f.tz * across), 1, -(f.tz * along - f.tx * across)];
  const k = 1 / Math.hypot(...n);
  vehicle.place({ x: f.px, y: track.roadHeight(s, lateral), z: f.pz, tx: f.tx, tz: f.tz, up: { x: n[0] * k, y: n[1] * k, z: n[2] * k } });
}
