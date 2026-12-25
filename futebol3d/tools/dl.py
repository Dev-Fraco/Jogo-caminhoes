import urllib.request,json,os,time
D='../mo/'; r='https://huggingface.co/datasets/codepawl/'; os.chdir(D)
cm=[json.loads(l) for l in open('cmu.jsonl')]; s1={json.loads(l)['id']:json.loads(l) for l in open('s100.jsonl')}
c='10_01 10_02 10_03 10_05 10_06 11_01 16_35 16_36 09_01 16_57 16_51 16_53 16_03 118_05 127_17 127_23 127_24 90_16 90_18 140_03 140_06 77_02 79_69 141_16 114_12 75_16 124_04 141_11 91_59 75_01 14_06 35_20 113_24 127_05'.split()
s='Neutral_ID Neutral_FW Neutral_FR Neutral_BR Neutral_SR Aeroplane_FR Akimbo_ID Rushed_FR Elated_FR Depressed_FW BentKnees_ID BentKnees_SW ArmsAboveHead_ID WideLegs_ID LookUp_ID HighKnees_FR RaisedRightArm_FR BeatChest_FR'.split()
J=[]
for d in cm:
    k='_'.join(d['id'].split('-')[0].split('_')[:2])
    if k in c: J.append((c.index(k),r+'cmu-mocap-glb/resolve/main/'+d['files'].get('skeleton'),'c_'+k+'.glb'))
J.sort()
S=[(0,r+'100style-glb/resolve/main/'+s1[i]['files']['skeleton'],'s_'+i+'.glb') for i in s if i in s1]
for _,u,o in S+J:
    if os.path.exists(o): continue
    for t in range(12):
        try: urllib.request.urlretrieve(u,o+'.part'); os.rename(o+'.part',o); print('ok',o,flush=True); break
        except urllib.error.HTTPError as e:
            w=int(e.headers.get('Retry-After') or 0) or min(300,20*(t+1)); print(e.code,'wait',w,flush=True)
            if e.code!=429: break
            time.sleep(w)
    time.sleep(1.5)
print('DONE')
