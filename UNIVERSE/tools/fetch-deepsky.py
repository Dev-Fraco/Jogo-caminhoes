"""Baixa as fotos do Hubble e do Webb e os dados de cada uma (posição, campo, orientação, distância, crédito).
Uso: python3 -I tools/fetch-deepsky.py <pasta de trabalho>. Fontes: esahubble.org e esawebb.org (CC BY 4.0)."""
import concurrent.futures as cf, html, json, os, re, subprocess, sys
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
IDS = dict(orion='heic0601a', carina='heic0707a', pilares='heic1501a', caranguejo='heic0515a', anel='heic1310a', cabeca='heic1307a', veu='heic1520a', borboleta='heic0910h', olhogato='heic0414a',
  tarantula='heic1206a', bolha='heic1608a', helix='heic0307a', lagoa='heic1808a', penhascos='weic2205a', anelsul='weic2207b', rho='weic2316a', pilareswebb='weic2216b', casa='weic2330a', aguia='heic0506b',
  andromeda='heic2501a', triangulo='heic1901a', rodamoinho='heic0506a', sombrero='opo0328a', charuto='heic0604a', cata='heic0602a', antenas='heic0615a', quinteto='weic2208a', campowebb='weic2209a', ultracampo='heic1406a',
  ngc1300='heic0503a', m83='heic1403a', bode='heic0710a', m87='heic0815a', ngc346='weic2301a', m74='weic2403a', phantom='weic2403g', omega='heic0305a', monoceros='heic0503b', pinguim='weic2420a')
def get(u, t=60):
    r = subprocess.run(['curl', '-sfL', '-m', str(t), u], capture_output=True)
    if r.returncode or not r.stdout: raise OSError(f'curl {r.returncode}')
    return r.stdout
META = os.path.join(out, "meta.json"); DONE = json.load(open(META)) if os.path.exists(META) else {}
def one(item):
    if "title" in DONE.get(item[0], {}) and os.path.exists(os.path.join(out, item[0] + ".jpg")): return item[0], DONE[item[0]]   # retoma de onde parou
    key, i = item; site = 'esawebb' if i.startswith('weic') else 'esahubble'
    try: page = get(f'https://{site}.org/images/{i}/').decode('utf8', 'replace')
    except Exception as e: return key, dict(id=i, error=str(e)[:80])
    title = html.unescape(re.sub(r'\s+', ' ', re.search(r'<title>(.*?)\|', page, re.S).group(1))).strip()
    t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]*>', ' ', page)))
    f = lambda r: (re.search(r, t) or [None, None])[1]
    m = dict(id=i, title=title, ra=f(r'Position \(RA\): ([\d. ]+)'), dec=f(r'Position \(Dec\): (-?[\d.° \'"]+)'), fov=f(r'Field of view: ([\d.]+ x [\d.]+ \w+)'), north=f(r'Orientation: North is ([\d.]+° \w+)'),
             distance=f(r'Distance: ([\d. ]+(?:million |billion )?light years)'), credit=f(r'Credit: (.{5,260}?) (?:Usage of|About the)'), size=f(r'Size: (\d+ x \d+)'))
    p = os.path.join(out, key + '.jpg')
    if not os.path.exists(p):
        for kind in ('publicationjpg', 'large', 'screen'):
            try: d = get(f'https://cdn.{site}.org/archives/images/{kind}/{i}.jpg', 100); open(p, 'wb').write(d); m['kind'] = kind; break
            except Exception as e: m['falha'] = str(e)[:60]
    return key, m
with cf.ThreadPoolExecutor(4) as ex: r = dict(ex.map(one, IDS.items()))
json.dump(r, open(os.path.join(out, 'meta.json'), 'w'), ensure_ascii=False, indent=1)
for k, m in r.items(): print(k, m.get('error') or f"{m['id']} | {m['title'][:60]} | {m['ra']} | {m['dec']} | {m['fov']} | {m['north']} | {m['distance']} | {m['size']} | {m.get('kind', m.get('falha'))}")
