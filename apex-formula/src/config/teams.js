/**
 * Onze equipes e 22 pilotos inventados. `power` e `downforce` multiplicam o motor e a pressão aerodinâmica do carro de
 * referência; `skill` (0 a 1) define ritmo e regularidade do piloto. Tudo isso entra pela física, nunca no resultado.
 */
const team = (id, name, short, [base, accent, dark, rim], sponsors, power, downforce, drivers) => Object.freeze({
  id, name, short, power, downforce,
  livery: Object.freeze({ name, base, accent, dark, rim, sponsors }),
  drivers: drivers.map(([driver, code, number, helmet, skill]) => Object.freeze({ name: driver, code, number, helmet, skill })),
});

export const TEAMS = Object.freeze([
  team('solara', 'Solara Racing', 'Solara', ['#c8102e', '#f4f1ea', '#17181c', '#ffcf1f'], ['VELTRIQ', 'Tuparim'], 0.99, 0.985, [['Ivo Santerre', 'SAN', 7, '#f4f1ea', 0.9], ['Caio Brandt', 'BRA', 22, '#ffcf1f', 0.84]]),
  team('boreal', 'Boreal GP', 'Boreal', ['#0b7d86', '#e9f3f2', '#0a1d22', '#d8dee0'], ['Lumiarda', 'NEBRIX'], 1, 1, [['Elias Norrgard', 'NRG', 3, '#f2622e', 0.98], ['Tomas Keldan', 'KEL', 31, '#e9f3f2', 0.91]]),
  team('corvane', 'Corvane Motorsport', 'Corvane', ['#16254f', '#ffb81c', '#0a0f1f', '#ffb81c'], ['KORVUM', 'SERRAL'], 1, 0.995, [['Matteo Rovelli', 'ROV', 12, '#ffb81c', 0.95], ['Dario Quintal', 'QUI', 45, '#e14b8a', 0.87]]),
  team('tormenta', 'Tormenta Racing', 'Tormenta', ['#f26a1b', '#10151c', '#10151c', '#f4f4f4'], ['Orvanda', 'KORVUM'], 0.995, 0.995, [['Rafael Ourique', 'OUR', 9, '#10151c', 0.94], ['Luka Zemljic', 'ZEM', 52, '#58c4dd', 0.89]]),
  team('argenta', 'Argenta Corse', 'Argenta', ['#b9c0c6', '#0f6b4f', '#1b2226', '#0f6b4f'], ['NEBRIX', 'VELTRIQ'], 0.99, 0.99, [['Nico Aldmann', 'ALD', 18, '#0f6b4f', 0.92], ['Pietro Salvane', 'SLV', 64, '#d4212f', 0.83]]),
  team('nordhal', 'Nordhal', 'Nordhal', ['#1d5fd1', '#ffffff', '#0c1a33', '#ffffff'], ['SERRAL', 'Lumiarda'], 0.985, 0.985, [['Soren Vikdal', 'VIK', 26, '#ffffff', 0.88], ['Arne Lofstad', 'LOF', 71, '#ffe14d', 0.8]]),
  team('kitaro', 'Kitaro Engineering', 'Kitaro', ['#f2f2ee', '#d5162b', '#22252a', '#d5162b'], ['Tuparim', 'Orvanda'], 0.99, 0.98, [['Haru Minazuki', 'MIN', 5, '#d5162b', 0.9], ['Kenta Oribe', 'ORI', 38, '#2b57c9', 0.82]]),
  team('pampa', 'Pampa GP', 'Pampa', ['#7ac3e8', '#1a2140', '#1a2140', '#f7d23e'], ['VELTRIQ', 'SERRAL'], 0.98, 0.98, [['Bautista Lerma', 'LER', 15, '#f7d23e', 0.86], ['Joaquin Arriaza', 'ARR', 60, '#1a2140', 0.79]]),
  team('lumen', 'Lumen Grand Prix', 'Lumen', ['#e8d41c', '#16181a', '#16181a', '#e8d41c'], ['Lumiarda', 'KORVUM'], 0.98, 0.975, [['Oliver Tamsin', 'TAM', 20, '#16181a', 0.85], ['Emil Castagne', 'CAS', 77, '#9b4dca', 0.78]]),
  team('ravena', 'Ravena Autosport', 'Ravena', ['#5a2a86', '#f0a6ca', '#1c1028', '#f0a6ca'], ['Orvanda', 'NEBRIX'], 0.975, 0.975, [['Adrien Volcourt', 'VOL', 28, '#f0a6ca', 0.84], ['Milan Hradek', 'HRA', 83, '#6fd08c', 0.76]]),
  team('ferrox', 'Ferrox Racing Team', 'Ferrox', ['#2c3a30', '#c9e265', '#141a16', '#c9e265'], ['Tuparim', 'Lumiarda'], 0.975, 0.97, [['Jonas Wexley', 'WEX', 33, '#c9e265', 0.82], ['Idris Belkanem', 'BEL', 90, '#f2f2ee', 0.75]]),
]);

export const teamById = (id) => TEAMS.find((t) => t.id === id) ?? TEAMS[0];
/** Pintura do carro de um piloto. */
export const liveryOf = (t, driver) => ({ ...t.livery, number: driver.number, helmet: driver.helmet });
