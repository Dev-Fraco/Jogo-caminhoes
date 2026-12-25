import json,gzip,struct,numpy as np
A='../pk/ara3d-data/package/assets/'
T={'Uint32Array':'u4','Uint16Array':'u2','Uint8Array':'u1','Float32Array':'f4','Int16Array':'i2','Int32Array':'i4','Int8Array':'i1'}
def load(f):
    b=gzip.open(A+f).read(); n=struct.unpack('<I',b[4:8])[0]; h=json.loads(b[8:8+n]); o=8+n
    r={}
    for a in h['arrays']:
        t=np.dtype(T[a['type']]); r[a['name']]=(a,)
    r={'meta':h['meta'],'_h':h['arrays'],'_b':b,'_o':o}
    for a in h['arrays']:
        t=np.dtype(T[a['type']]); L=a.get('length',a.get('count'))
        r[a['name']]=np.frombuffer(b,t,L,o+a['offset'])
    return r
