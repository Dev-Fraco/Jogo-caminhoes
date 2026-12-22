#!/usr/bin/env python3
"""Gera src/data/exoplanets.json a partir da NASA Exoplanet Archive (tabela pscomppars).

Uso: python3 -I tools/build-exoplanets.py planets.csv src/data/exoplanets.json
O CSV vem de https://exoplanetarchive.ipac.caltech.edu/TAP/sync (consulta em docs/DADOS.md).
Linha: [estrela, planeta, período d, semieixo UA, massa Terra, raio Terra, excentricidade, inclinação° | null, temp. de equilíbrio K,
        massa: 0 medida, 1 mínima, 2 estimada; 1 se o raio é estimado, ano, método]
"""
import csv, json, sys

METHOD = {'Radial Velocity': 'velocidade radial', 'Transit': 'trânsito', 'Imaging': 'imagem direta'}
num = lambda s: None if s == '' else float('%.6g' % float(s))
rows, hosts = [], {}
for r in csv.DictReader(open(sys.argv[1], encoding='utf8')):
    rows.append([r['hostname'], r['pl_name'], float('%.9g' % float(r['pl_orbper'])), num(r['pl_orbsmax']), num(r['pl_bmasse']), num(r['pl_rade']), num(r['pl_orbeccen']) or 0,
                 num(r['pl_orbincl']), num(r['pl_eqt']), {'Mass': 0, 'Msini': 1}.get(r['pl_bmassprov'], 2), int('CALCULATED' in r['pl_rade_reflink']), int(r['disc_year']), METHOD[r['discoverymethod']]])
    hosts[r['hostname']] = [num(r['ra']) and float(r['ra']), float(r['dec']), float('%.7g' % float(r['sy_dist'])), num(r['st_mass']), num(r['st_rad']), num(r['st_teff']), float('%.4g' % 10 ** float(r['st_lum'])), num(r['sy_vmag'])]
json.dump({'planets': rows, 'hosts': hosts}, open(sys.argv[2], 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'planetas em', len(hosts), 'estrelas')
