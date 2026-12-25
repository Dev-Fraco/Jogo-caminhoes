from clips import *
import pickle,sys
def L():
    loop('idle','s_Neutral_ID',3,5,curl=.45); loop('maoscintura','s_Akimbo_ID',3,5,curl=.5); loop('andar','s_Neutral_FW',.9,1.35,dirn=(0,1),vmin=.6,curl=.5)
    loop('trote','s_Neutral_FR',.6,.95,dirn=(0,1),vmin=1.5,curl=.7); loop('corrida','c_16_35',.6,.8,dirn=(0,1),vmin=2,curl=.8); loop('sprint','c_09_01',.55,.8,dirn=(0,1),vmin=3,curl=.8)
    stride('sprint',1.3); stride('corrida',1.12)
    loop('recuo','s_Neutral_BR',.6,1.0,dirn=(0,-1),vmin=1,curl=.6); loop('lateralE','s_Neutral_SR',.5,1.2,dirn=(1,0),vmin=1,curl=.55); C['lateralD']=mirror(C['lateralE']); C['lateralD']['dir']=(-1,0)
    loop('goleiro','c_140_06',2.5,5,rng=(9,29),curl=.2); loop('goleiroE','s_BentKnees_SW',.7,1.6,dirn=(1,0),vmin=.4,curl=.2); C['goleiroD']=mirror(C['goleiroE']); C['goleiroD']['dir']=(-1,0)
    loop('aviaozinho','s_Aeroplane_FR',.6,.95,dirn=(0,1),vmin=1.5,curl=.1); loop('cansado','s_Depressed_FW',.9,1.6,dirn=(0,1),vmin=.4,curl=.4); loop('joelhosaltos','s_HighKnees_FR',.6,1.1,dirn=(0,1),vmin=.8,curl=.6)
    loop('bracoalto','s_RaisedRightArm_FR',.6,.95,dirn=(0,1),vmin=1.5,curl=.9); loop('batepeito','s_BeatChest_FR',.6,1.6,dirn=(0,1),vmin=1.2,curl=.9)
def A():
    action('chute','c_10_01',4.05,6.0,'kick'); action('passe','c_10_05',1.75,3.55,'kick'); action('cruzamento','c_10_02',2.0,4.1,'kick'); action('chapa','c_11_01',2.1,4.2,'kick')
    action('voleio','c_75_16',2.75,4.7,'kick',at=1.22); action('cabeceio','c_16_03',.95,2.6,nod=.86); action('cabeceiocorrida','c_75_01',1.3,3.2,nod=1.1)
    for n in('chute','passe','cruzamento'): C[n+'E']=mirror(C[n])
    action('freada','c_16_57',.1,1.9,face='move'); action('viradaE','c_16_51',0.1,1.45,yaw=True); action('viradaD','c_16_53',0,1.15,yaw=True); action('finta','c_127_17',.1,3.1,face='move')
    action('queda','c_127_24',0,2.6,face='move',ground=8); action('quedacostas','c_90_18',.35,2.1); action('levantar','c_140_03',1.4,6.0,face='end')
    action('aceno','c_141_16',0,2.4); action('alongar','c_114_12',4.0,9.2,curl=.1); action('festa','c_79_69',2.0,12.2,curl=.9); action('giro','c_91_59',.2,2.0,yaw=True,curl=.2); action('salto','c_118_05',.9,3.7,curl=.9); action('lancamao','c_141_11',1.5,3.3,curl=.2)
ST=dict(hp=(0,-.02,0))
def H():
    # carrinho
    author('carrinho',[(0,dict(hp=(0,-.05,0),hr=(0,12,0),fL=(.1,0,.3),fR=(-.1,.05,-.35),hL=(.2,-.3,-.2),hR=(-.2,-.2,.3))),
      (.2,dict(hp=(0,-.28,.75),hr=(0,-8,-4),fL=(.12,.0,.85),fR=(-.1,.12,.9),tL=(-10,0,0),kL=(.6,0,1),hL=(.45,-.25,-.1),hR=(-.4,-.15,.2))),
      (.42,dict(hp=(.02,-.69,1.6),hr=(0,-38,-14),sp=(18,8,-8),fL=(.25,-.0,1.75),kL=(1,.2,.4),tL=(30,30,-60),fR=(-.13,.06,2.4),tR=(-25,0,0),hd=(25,0,5),hL=(.5,-.42,-.32),hR=(-.5,-.05,.25),cu=(.2,))),
      (.75,dict(hp=(.02,-.72,3.0),hr=(0,-42,-16),fL=(.25,-.0,3.1),fR=(-.13,.05,3.85))),
      (1.05,dict(hp=(.02,-.72,3.75),hr=(0,-34,-14),fL=(.25,0,3.8),fR=(-.13,.03,4.55),sp=(26,6,-4))),
      (1.4,dict(hp=(.0,-.62,4.0),hr=(0,2,-8),sp=(30,0,0),fR=(-.18,0,4.45),tR=(0,0,0),kL=(.7,0,1),fL=(.2,.03,3.75),tL=(45,20,-20),hL=(.35,-.5,.1),hR=(-.2,-.35,.35),hd=(0,0,0))),
      (1.8,dict(hp=(0,-.32,4.2),hr=(0,22,0),sp=(20,0,0),fL=(.14,.04,4.0),tL=(35,0,0),kL=(.2,0,1),cu=(.5,))),(2.2,dict(hp=(0,-.02,4.4),hr=(0,3,0),sp=(4,0,0),fL=(.12,0,4.42),fR=(-.13,0,4.36),tL=(0,0,0),hL=DEF['hL'],hR=DEF['hR']))],ev=.55,foot='R',ball=(-.13,.11,.95))
    G=dict(hp=(0,-.2,0),hr=(0,22,0),sp=(14,0,0),hd=(-26,0,0),fL=(.27,0,0),fR=(-.27,0,0),kL=(.5,0,1),kR=(-.5,0,1),hL=(.36,-.3,.34),hR=(-.36,-.3,.34),eL=(1,-.5,-.3),eR=(-1,-.5,-.3),cu=(.12,))
    # defesa voando p/ a direita do goleiro (x negativo)
    author('voo',[(0,G),(.16,dict(hp=(-.12,-.34,.04),hr=(0,24,-6),fR=(-.5,0,.08),hL=(.2,-.35,.4),hR=(-.4,-.3,.35))),
      (.36,dict(hp=(-.72,-.1,.12),hr=(-6,14,38),sp=(0,14,0),hd=(-14,-20,-10),fL=(.12,.03,.05),fR=(-.52,0,.08),tR=(25,-20,0),tL=(35,0,0),hL=(-.18,.38,.36),hR=(-.42,.3,.3),eL=(1,.3,-.2),eR=(-1,-.4,-.4))),
      (.56,dict(hp=(-1.7,.12,.16),hr=(-10,8,80),sp=(-4,10,0),fw=(0,),fL=(.12,.16,-.12),fR=(-.1,.05,-.05),tL=(35,0,0),tR=(35,0,0),hL=(-.14,.66,.16),hR=(-.3,.6,.12),hd=(-10,-20,-12))),
      (.8,dict(hp=(-2.5,-.45,.18),hr=(-12,8,94),fL=(.14,.3,-.2),fR=(-.08,.12,-.1),hL=(-.1,.58,.26),hR=(-.26,.56,.2))),
      (.98,dict(hp=(-2.85,-.75,.18),hr=(-12,12,92),sp=(8,-4,0),hL=(-.02,.42,.36),hR=(-.2,.42,.32),fL=(.14,.38,.1),fR=(-.08,.25,.05))),
      (1.35,dict(hp=(-3.0,-.76,.2),hr=(-12,20,88),sp=(24,-4,0),hL=(.08,-.05,.36),hR=(-.1,-.05,.36),fL=(.12,.5,.3),fR=(-.1,.4,.25))),
      (1.8,dict(hp=(-2.95,-.6,.15),hr=(-10,30,40),sp=(26,0,0),fw=(.5,),fL=(-2.5,.02,.3),fR=(-1.7,.05,.1))),
      (2.2,dict(hp=(-2.9,-.45,.15),hr=(0,28,10),fw=(1,),fL=(-2.7,0,.35),fR=(-3.02,.03,-.2),tR=(40,0,0),tL=(0,0,0))),(2.7,dict(hp=(-2.9,-.06,.2),hr=(0,8,0),sp=(8,0,0),fR=(-3.05,0,.15),fL=(-2.75,0,.2),tR=(0,0,0),hd=(0,0,0)))],ev=.56,foot='hands',ball=(-.75,1.05,.3)); C['vooE']=mirror(C['voo'])
    author('defesabaixa',[(0,G),(.2,dict(hp=(-.25,-.5,.05),hr=(0,30,18),fR=(-.62,0,.1),fL=(.2,0,-.05),hR=(-.5,-.5,.4),hL=(-.2,-.5,.5))),(.42,dict(hp=(-.95,-.72,.12),hr=(-8,20,72),sp=(4,6,0),fw=(0,),fL=(.14,.25,.1),fR=(-.06,.12,.0),hL=(-.1,.52,.36),hR=(-.28,.52,.3),hd=(-10,-10,0),eL=(1,.2,0))),
      (.7,dict(hp=(-1.35,-.77,.15),hr=(-10,18,90),hL=(-.05,.45,.36),hR=(-.22,.45,.34))),(1.1,dict(hr=(-10,24,86),sp=(26,0,0),hL=(.08,-.05,.36),hR=(-.1,-.05,.36),fL=(.12,.45,.3),fR=(-.1,.35,.25))),(1.6,dict(hp=(-1.3,-.6,.12),hr=(-8,30,40),fw=(.5,),fL=(-.9,.02,.3),fR=(0,.05,.1))),
      (2.0,dict(hp=(-1.25,-.45,.1),hr=(0,28,10),fw=(1,),fL=(-1.05,0,.35),fR=(-1.37,.03,-.2),tR=(40,0,0))),(2.5,dict(hp=(-1.25,-.06,.1),hr=(0,8,0),sp=(8,0,0),fR=(-1.4,0,.1),fL=(-1.1,0,.12),tR=(0,0,0),hd=(0,0,0)))],ev=.45,foot='hands',ball=(-.7,.2,.4)); C['defesabaixaE']=mirror(C['defesabaixa'])
    author('encaixe',[(0,G),(.3,dict(hp=(0,-.3,.05),hr=(0,26,0),hL=(.12,-.2,.5),hR=(-.12,-.2,.5),eL=(.8,-1,0),eR=(-.8,-1,0))),(.5,dict(hp=(0,-.26,.0),hr=(0,30,0),sp=(26,0,0),hL=(.08,-.22,.3),hR=(-.08,-.22,.3),hd=(-10,0,0),cu=(.35,))),(.9,dict(hp=(0,-.2,.02))),(1.4,dict(hp=(0,-.04,0),hr=(0,4,0),sp=(6,0,0),fL=(.16,0,0),fR=(-.16,0,0),hd=(0,0,0)))],ev=.42,foot='hands',ball=(0,1.05,.5))
    author('defesaalta',[(0,G),(.22,dict(hp=(0,-.38,.02),hr=(0,28,0),hL=(.4,-.4,.0),hR=(-.4,-.4,.0))),(.42,dict(hp=(0,.12,.12),hr=(0,0,0),sp=(-6,0,0),hd=(-24,0,0),fL=(.14,.12,.05),fR=(-.13,.3,.16),tL=(40,0,0),tR=(25,0,0),hL=(.14,.5,.22),hR=(-.14,.5,.22),eL=(1,0,.3),eR=(-1,0,.3))),(.58,dict(hp=(0,.36,.2),fL=(.14,.38,.08),fR=(-.13,.62,.32),hL=(.11,.6,.2),hR=(-.11,.6,.2))),(.74,dict(hp=(0,.24,.26),fL=(.14,.26,.12),fR=(-.13,.45,.36),hL=(.12,.3,.36),hR=(-.12,.3,.36))),
      (.95,dict(hp=(0,-.16,.32),hr=(0,16,0),sp=(20,0,0),fL=(.16,0,.24),fR=(-.15,0,.38),tL=(0,0,0),tR=(0,0,0),hL=(.08,-.2,.3),hR=(-.08,-.2,.3),hd=(0,0,0),cu=(.35,))),(1.5,dict(hp=(0,-.03,.34),hr=(0,3,0),sp=(5,0,0),fL=(.15,0,.32),fR=(-.15,0,.36)))],ev=.58,foot='hands',ball=(0,2.45,.4))
    author('lateral',[(0,dict(hp=(0,-.02,0),hL=(.12,-.1,.38),hR=(-.12,-.1,.38),eL=(1,-.6,0),eR=(-1,-.6,0),fL=(.13,0,.0),fR=(-.13,0,-.05),cu=(.3,))),(.45,dict(hL=(.12,.38,.12),hR=(-.12,.38,.12),sp=(-6,0,0),eL=(1,.1,.4),eR=(-1,.1,.4))),(.85,dict(hp=(0,-.08,.1),hr=(0,-10,0),sp=(-24,0,0),hL=(.12,.32,-.2),hR=(-.12,.32,-.2),hd=(14,0,0),fL=(.13,0,.34),fR=(-.13,.0,-.2),tR=(18,0,0))),
      (1.08,dict(hp=(0,-.06,.24),hr=(0,8,0),sp=(12,0,0),hL=(.13,.5,.3),hR=(-.13,.5,.3),tR=(38,0,0),hd=(0,0,0),cu=(.1,))),(1.3,dict(hp=(0,-.1,.34),hr=(0,18,0),sp=(30,0,0),hL=(.2,.0,.58),hR=(-.2,.0,.58),eL=(1,-.4,0),eR=(-1,-.4,0),fR=(-.13,.06,.1))),(1.75,dict(hp=(0,-.02,.42),hr=(0,2,0),sp=(3,0,0),hL=DEF['hL'],hR=DEF['hR'],fR=(-.13,0,.42),fL=(.13,0,.38),tR=(0,0,0),cu=(.5,)))],ev=1.1,foot='hands',ball=(0,2.05,.45))
    author('dominiopeito',[(0,ST),(.3,dict(hp=(0,-.1,-.04),hr=(0,-6,0),sp=(-22,0,0),hd=(18,0,0),hL=(.5,-.2,-.12),hR=(-.5,-.2,-.12),fL=(.17,0,.12),fR=(-.17,0,-.14))),(.48,dict(hp=(0,-.16,-.08),sp=(-12,0,0),hd=(30,0,0))),(.8,dict(hp=(0,-.06,0),hr=(0,6,0),sp=(14,0,0),hd=(24,0,0),hL=(.36,-.42,.1),hR=(-.36,-.42,.1))),(1.1,dict(hp=(0,-.02,0),hr=(0,0,0),sp=(2,0,0),hd=(4,0,0),hL=DEF['hL'],hR=DEF['hR']))],ev=.36,foot='chest',ball=(0,1.38,.3))
    author('joelhos',[(0,dict(hp=(0,-.06,0),hr=(0,8,0),fL=(.12,0,.3),fR=(-.12,.1,-.3),hL=(.3,-.3,.2),hR=(-.3,-.3,-.1))),(.28,dict(hp=(0,-.38,1.1),hr=(0,-6,0),fL=(.14,.03,.75),fR=(-.14,.03,.7),tL=(70,0,0),tR=(70,0,0),hL=(.5,-.1,.1),hR=(-.5,-.1,.1))),(.48,dict(hp=(0,-.47,2.1),hr=(0,-14,0),sp=(-14,0,0),fL=(.17,.0,1.66),fR=(-.17,.0,1.66),tL=(92,0,0),tR=(92,0,0),hL=(.62,.18,.08),hR=(-.62,.18,.08),hd=(-16,0,0),cu=(.95,),eL=(.3,-1,-.3),eR=(-.3,-1,-.3))),
      (1.1,dict(hp=(0,-.47,4.2),fL=(.17,0,3.76),fR=(-.17,0,3.76),hr=(0,-18,0),sp=(-20,0,0))),(1.7,dict(hp=(0,-.47,5.0),fL=(.17,0,4.56),fR=(-.17,0,4.56),hr=(0,-10,0),hL=(.3,.5,.12),hR=(-.3,.5,.12),hd=(-24,0,0))),(2.5,dict(hL=(.34,.46,.1),hR=(-.34,.46,.1))),(3.0,dict(hr=(0,16,0),sp=(12,0,0),hp=(0,-.5,5.05),fL=(.15,0,5.3),tL=(0,0,0),hL=(.2,-.35,.4),hR=(-.3,-.4,.2),hd=(0,0,0),cu=(.5,))),(3.6,dict(hp=(0,-.02,5.35),hr=(0,2,0),sp=(2,0,0),fL=(.13,0,5.36),fR=(-.13,0,5.3),tR=(0,0,0),hL=DEF['hL'],hR=DEF['hR']))])
    author('soco',[(0,ST),(.25,dict(hp=(0,-.26,0),hr=(0,18,0),sp=(20,0,0),hL=(.3,-.4,.0),hR=(-.3,-.35,-.05),cu=(.95,),fL=(.17,0,.1),fR=(-.17,0,-.08),eR=(-.6,-.6,-1))),(.48,dict(hp=(0,.12,.08),hr=(0,-4,0),sp=(-10,0,-10),fL=(.15,.2,.12),fR=(-.14,.32,-.12),tL=(35,0,0),tR=(35,0,0),hR=(-.18,.58,.2),hL=(.34,-.2,.15),hd=(-12,0,0))),(.62,dict(hp=(0,.2,.1),fL=(.15,.27,.12),fR=(-.14,.4,-.1))),(.84,dict(hp=(0,-.2,.12),hr=(0,12,0),sp=(12,0,0),fL=(.16,0,.18),fR=(-.16,0,-.02),tL=(0,0,0),tR=(0,0,0),hR=(-.3,.1,.42))),
      (1.05,dict(hR=(-.3,.42,.3),hp=(0,-.08,.12),hr=(0,0,0),sp=(-6,0,0))),(1.2,dict(hR=(-.28,-.05,.42),sp=(10,0,0))),(1.4,dict(hR=(-.3,.42,.3),sp=(-6,0,0))),(1.56,dict(hR=(-.28,-.05,.42),sp=(8,0,0))),(2.0,dict(hp=(0,-.02,.1),hr=(0,0,0),sp=(0,0,0),hL=DEF['hL'],hR=DEF['hR'],cu=(.5,),fL=(.13,0,.12),fR=(-.13,0,.08),hd=(0,0,0)))])
    author('reclamar',[(0,ST),(.35,dict(hL=(.5,-.12,.34),hR=(-.5,-.12,.34),eL=(.4,-1,-.2),eR=(-.4,-1,-.2),cu=(.08,),pr=(-70,),sp=(-6,0,0),hd=(-4,10,0),hp=(0,-.05,0))),(.8,dict(hL=(.56,-.06,.28),hR=(-.56,-.06,.28),hd=(-6,-14,4))),(1.2,dict(hL=(.46,-.16,.36),hR=(-.46,-.16,.36),hd=(0,12,-4),sp=(6,0,0))),(1.7,dict(hL=(.55,-.04,.3),hR=(-.55,-.04,.3),hd=(-8,0,0),sp=(-6,0,0))),(2.3,dict(hL=DEF['hL'],hR=DEF['hR'],cu=(.5,),pr=(0,),sp=(0,0,0),hd=(0,0,0),hp=(0,-.02,0)))])
    author('palmas',[(0,ST)]+[(.3+i*.17,dict(hL=(.05 if i%2 else .2,.12,.42),hR=(-.03 if i%2 else -.18,.12,.42),cu=(.1,),eL=(1,-.8,-.2),eR=(-1,-.8,-.2),pr=(20,),hd=(-4,-14+i*2.4,0))) for i in range(13)]+[(2.9,dict(hL=DEF['hL'],hR=DEF['hR'],cu=(.5,),pr=(0,),hd=(0,0,0)))])
    author('drible',[(0,dict(hp=(0,-.08,0),hr=(0,8,0))),(.2,dict(hp=(.05,-.1,.2),fR=(-.05,.12,.55),hr=(-8,8,0),hL=(.4,-.35,.2),hR=(-.4,-.35,-.1),hd=(14,0,0))),(.36,dict(hp=(.04,-.12,.35),fR=(.22,.24,.72),kR=(-.4,0,1),hr=(-16,8,0))),(.52,dict(hp=(-.03,-.16,.5),fR=(-.3,.1,.72),hr=(10,10,-4))),(.64,dict(hp=(-.12,-.18,.62),fR=(-.36,0,.68),sp=(6,0,0))),(.82,dict(hp=(.0,-.12,.85),fL=(.3,.12,1.0),fR=(-.36,0,.68),tR=(20,0,0),hr=(-14,12,4),hL=(.35,-.35,-.1),hR=(-.35,-.35,.2))),(1.0,dict(hp=(.2,-.14,1.2),fL=(.42,0,1.35),fR=(-.25,.08,.8),tR=(40,0,0))),(1.35,dict(hp=(.2,-.04,1.5),hr=(0,3,0),sp=(3,0,0),fL=(.33,0,1.5),fR=(.07,0,1.5),tR=(0,0,0),hL=DEF['hL'],hR=DEF['hR'],hd=(0,0,0)))])
def F():
    import novos; from novos import v,F as f5,B,H as h7,W,S,D
    loop('conduz',v(B,73.5,77.2),.5,1.3,curl=.4); loop('sola',v(f5,188.0,192.4),.8,1.8,curl=.4)
    action('puxada',v(f5,192.6,194.0),0,1.3); action('corte',v(f5,78.1,79.6),0,1.3); action('girobola',v(h7,300.3,302.0),0,1.3,yaw=True); C['girobolaD']=mirror(C['girobola'])
    action('chapacurtaE',v(D,351.9,353.0),0,1.0,'kick','L'); action('boteE',v(W,328.7,330.0),0,1.0,'kick','L',at=.23,face='pe'); action('dominioE',v(W,276.9,278.0),0,1.0,'kick','L',at=.43,face='pe')
    action('colocado',v(S,457.7,459.1),0,1.35,'kick','R'); action('dominiocoxaE',v(h7,46,48.5),.05,1.6); action('passeforte','c_10_06',2.6,4.3,'kick')
    C['dominiocoxaE'].update(ev=.5,foot='L',ball=dict(p=[.12,1.0,.42]))
    for n in('boteE','dominioE'): C[n]['ball']['p'][1]=.11
    for n in('puxada','corte'): C[n+'E']=mirror(C[n])
    for n in('chapacurta','bote','dominio','dominiocoxa'): C[n]=mirror(C[n+'E'])
    for n in('colocado','passeforte'): C[n+'E']=mirror(C[n])
    loop('cercaE','c_102_28',.5,1.6,dirn=(1,0),vmin=.5,curl=.25); C['cercaD']=mirror(C['cercaE']); C['cercaD']['dir']=(-1,0); loop('mancando','c_77_19',1,2.4,dirn=(0,1),vmin=.2)
    action('tropeco','c_22_12',0,1.7,face='move'); action('peixinho','c_127_23',0,2.6,face='move',ground=8)
    p=fk(C['peixinho']['g'],C['peixinho']['h']); k=int(p[:int(1.6*FPS),JI['hips'],1].argmax()); q=p[k,JI['head']]; C['peixinho'].update(ev=k/FPS,foot='head',ball=dict(p=[float(q[0]),float(q[1]+.05),float(q[2]+.22)])); print('peixinho',k/FPS,q)
    action('arbcartao','c_13_27',15.2,17.0); action('arbaponta','c_13_27',17.3,18.7); action('vantagem','c_13_27',20.2,22.6)
    author('apito',[(0,ST),(.22,dict(hR=(-.04,.17,.24),eR=(-1,-.7,.1),hd=(4,0,0))),(.75,dict(sp=(4,0,0))),(1.05,dict(hR=DEF['hR'],hd=(0,0,0),sp=(0,0,0),eR=DEF['eR']))])
    author('barreira',[(0,dict(hp=(0,-.03,0),hL=(.03,-.62,.2),hR=(-.03,-.62,.2),eL=(1,-.2,-.4),eR=(-1,-.2,-.4),fL=(.1,0,0),fR=(-.1,0,0),sp=(5,0,0))),(1.2,dict(hp=(.01,-.04,0),sp=(6,1,0))),(2.4,dict(hp=(0,-.03,0),sp=(5,0,0)))],root=False)
    C['barreira'].update(loop=1,speed=0.,dir=(0,1)); C['barreira'].pop('root',None); C['barreira']['root']=None
def run(f): C.clear(); {'L':L,'A':A,'H':H,'F':F}[f](); return dict(C)
if __name__=='__main__':
    from multiprocessing import Pool
    from PIL import Image,ImageDraw
    D={}
    for d in Pool(4).map(run,'LAHF'): D.update(d)
    pickle.dump(D,open('clips.pkl','wb')); names=list(D); im=[]
    for n in names:
        c=dict(D[n]); h=c['h'].copy(); 
        c=dict(g=c['g'],h=h,fps=30,T=np.arange(len(h))/30); s=anim.strip(c,12,ax=.0,W=1000,H=120); ImageDraw.Draw(s).text((2,12),n,fill=(255,220,90)); im.append(s)
    per=(len(im)+1)//2; W=Image.new('RGB',(2000,120*per))
    for i,s in enumerate(im): W.paste(s,((i//per)*1000,(i%per)*120))
    W.save('../m.png'); print(len(D),'clipes')
