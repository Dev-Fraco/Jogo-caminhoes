/**
 * Um passo do piloto virtual, na faixa de boxes ou na pista. O mesmo código serve ao jogo e aos testes sem tela.
 * @param {import('../race/Entrant.js').Entrant} e
 * @param {import('../race/RaceWeekend.js').RaceWeekend} weekend
 */
export function pilot(dt, e, weekend) {
  const { ai, vehicle, run } = e;
  ai.adapt(dt, vehicle);
  const timed = weekend.phase === 'qualifying' && run;
  if (timed && run.pit.mode) {
    vehicle.energy.mode = 0;
    run.pit.drive(vehicle, weekend.session.lane(e));
    ai.reset();
    return;
  }
  const slow = timed && run.stage !== 'fast';
  vehicle.energy.mode = slow ? 0 : ai.energyMode(vehicle.energy.level, ai.straight, ai.near);
  ai.tempo = slow ? 0.84 : 1;
  ai.toPits = timed && run.stage === 'in';
  ai.think(dt, e, weekend.entrants, timed ? !slow : weekend.phase === 'race' && !e.finished, weekend.caution);
  ai.drive(dt, vehicle, e.here);
}
