import export,json,gzip,os
m,b=export.anims(); O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets',''); j=json.load(open(O+'atletas.json')); j['clips']=m
json.dump(j,open(O+'atletas.json','w'),separators=(',',':')); d=gzip.compress(b,9,mtime=0); open(O+'animacoes.bin','wb').write(d); print(len(m),len(d)>>10,'KB')
for n in('bote','dominio','cabeceio','cabeceiocorrida','peixinho','conduz','corte','puxada','girobola'): print(n,{k:v for k,v in m[n].items() if k!='o'})
