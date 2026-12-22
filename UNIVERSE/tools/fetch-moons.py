"""Baixa da NASA/JPL Horizons os vetores das luas e planetas anões usados por tools/fit-moons.py. Uso: python3 -I tools/fetch-moons.py <pasta>"""
import json,sys,urllib.request,urllib.parse,time,os
from concurrent.futures import ThreadPoolExecutor
IDS={'phobos':(401,499,.3189),'deimos':(402,499,1.2624),'io':(501,599,1.769),'europa':(502,599,3.551),'ganymede':(503,599,7.155),'callisto':(504,599,16.69),
'mimas':(601,699,.942),'enceladus':(602,699,1.370),'tethys':(603,699,1.888),'dione':(604,699,2.737),'rhea':(605,699,4.518),'titan':(606,699,15.95),'iapetus':(608,699,79.33),
'ariel':(701,799,2.520),'umbriel':(702,799,4.144),'titania':(703,799,8.706),'oberon':(704,799,13.46),'miranda':(705,799,1.413),'triton':(801,899,5.877),'charon':(901,999,6.387),
'pluto':(999,10,90560),'ceres':('1;',10,1680),'vesta':('4;',10,1325)}
out=sys.argv[1]
def q(cmd,center,params):
    p={'format':'json','COMMAND':f"'{cmd}'",'OBJ_DATA':'NO','MAKE_EPHEM':'YES','EPHEM_TYPE':'VECTORS','CENTER':f"'500@{center}'",'REF_PLANE':'FRAME','REF_SYSTEM':'ICRF','VEC_TABLE':'2','OUT_UNITS':'KM-S','CSV_FORMAT':'YES','TIME_TYPE':'TDB',**params}
    for k in range(6):
        try:
            r=json.load(urllib.request.urlopen('https://ssd.jpl.nasa.gov/api/horizons.api?'+urllib.parse.urlencode(p),timeout=60)); t=r['result']
            rows=[l.split(',') for l in t.split('$$SOE')[1].split('$$EOE')[0].strip().split('\n')]
            return [[float(r[0])-2451545.0]+[float(x) for x in r[2:8]] for r in rows]
        except Exception as e: err=e; time.sleep(2+2*k)
    raise RuntimeError(f'{cmd} {err} '+(t[:300] if 't' in dir() else ''))
def job(n):
    f=f'{out}/{n}.json'
    if os.path.exists(f): return n
    c,ctr,P=IDS[n]
    if P>1000: d={'dense':q(c,ctr,{'START_TIME':"'2010-01-01'",'STOP_TIME':"'2050-01-01'",'STEP_SIZE':"'40 d'"})}
    else:
        # janela densa (6 períodos), média e longa com passo incomensurável com o período
        m=int(P*1440/16)
        a=q(c,ctr,{'START_TIME':"'2030-01-01'",'STOP_TIME':f"'JD {2462502.5+6*P:.4f}'",'STEP_SIZE':f"'{m} m'"})
        b=q(c,ctr,{'START_TIME':"'2028-01-01'",'STOP_TIME':"'2032-01-01'",'STEP_SIZE':f"'{int(P*1440*1.37)+7} m'" if P<20 else "'9 d'"})
        l=q(c,ctr,{'START_TIME':"'2020-01-01'",'STOP_TIME':"'2045-01-01'",'STEP_SIZE':f"'{max(int(P*1440*7.37)+13, 7*1440+431)} m'"})
        d={'dense':a,'mid':b,'long':l}
    json.dump(d,open(f,'w')); return n
with ThreadPoolExecutor(3) as ex:
    for n in ex.map(job,IDS): print(n,os.path.getsize(f'{out}/{n}.json')//1000,'KB',flush=True)
