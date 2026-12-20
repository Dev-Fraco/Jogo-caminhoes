// Água: lago com ondas, reflexo do céu e da lua, transparência na margem e ondulação da chuva; cachoeira com espuma e névoa.
import { THREE, world, scene, srand, rnd, GLOW } from './core.js';
import { heightAt, WATER_Y, POI } from './terrain.js';
import { MOON_DIR, skyUniforms } from './sky.js';

export const waterUniforms = {
  uTime: { value: 0 }, uNormal: { value: null }, uMoon: { value: MOON_DIR }, uRain: { value: 0 }, uWind: { value: 0.4 },
  uCloud: skyUniforms.uCloud, uFlash: skyUniforms.uFlash, uUnder: { value: 0 },
};

export function buildWater(T) {
  waterUniforms.uNormal.value = T.waterN;
  // disco do lago com profundidade gravada em cada vértice (margem transparente, fundo escuro)
  const L = POI.lago, R = L.r * 1.25, rings = 70, segs = 160;
  const pos = [], depth = [], idx = [];
  pos.push(L.x, WATER_Y, L.z); depth.push(Math.max(0, WATER_Y - heightAt(L.x, L.z)));
  for (let r = 1; r <= rings; r++) {
    const rr = R * Math.pow(r / rings, 0.9);
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2, x = L.x + Math.cos(a) * rr, z = L.z + Math.sin(a) * rr;
      pos.push(x, WATER_Y, z); depth.push(WATER_Y - heightAt(x, z));
    }
  }
  for (let s = 0; s < segs; s++) idx.push(0, 1 + ((s + 1) % segs), 1 + s);
  for (let r = 1; r < rings; r++) for (let s = 0; s < segs; s++) {
    const a = 1 + (r - 1) * segs + s, b = 1 + (r - 1) * segs + ((s + 1) % segs), c = a + segs, d = b + segs;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `attribute float aDepth; varying float vDepth; varying vec3 vWP;
      #include <fog_pars_vertex>
      void main(){ vDepth = aDepth; vec4 wp = modelMatrix*vec4(position,1.0); vWP = wp.xyz;
        vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D uNormal; uniform float uTime, uRain, uWind, uCloud, uFlash, uUnder; uniform vec3 uMoon;
      varying float vDepth; varying vec3 vWP;
      #include <fog_pars_fragment>
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      vec3 nrm(vec2 uv){ return texture2D(uNormal, uv).rgb*2.0-1.0; }
      void main(){
        if (vDepth < -0.05) discard;
        vec2 p = vWP.xz;
        float sp = 0.02 + uWind*0.04;
        vec3 n = nrm(p*0.05 + vec2(uTime*sp, uTime*sp*0.6)) + nrm(p*0.13 - vec2(uTime*sp*0.8, -uTime*sp*0.3)) + 0.5*nrm(p*0.4 + uTime*0.03);
        n = normalize(vec3(n.x*(0.25+uWind*0.4), 3.0, n.y*(0.25+uWind*0.4)));
        // gotas de chuva: anéis que se abrem
        if (uRain > 0.01) {
          vec2 cell = floor(p*1.3); vec2 f = fract(p*1.3) - 0.5;
          float r = h21(cell), t = fract(uTime*0.9 + r*7.0);
          float ring = sin((length(f - (vec2(h21(cell+3.1), h21(cell+7.7))-0.5)*0.6) - t*0.45)*60.0) * (1.0-t) * step(r, uRain);
          n.xz += ring * 0.25;
          n = normalize(n);
        }
        vec3 V = normalize(cameraPosition - vWP);
        float fres = 0.02 + 0.98*pow(1.0 - max(dot(n, V), 0.0), 5.0);
        vec3 R = reflect(-V, n);
        vec3 skyC = mix(vec3(0.07,0.1,0.16), vec3(0.012,0.02,0.045), smoothstep(0.0, 0.6, R.y)) + vec3(0.5,0.55,0.7)*uFlash*0.3;
        skyC *= mix(0.35, 1.0, smoothstep(0.02, 0.12, R.y));                   // silhueta escura das árvores refletida perto da margem
        float md = max(dot(R, uMoon), 0.0);
        float glitter = pow(fract(sin(dot(floor(vWP.xz*14.0 + n.xz*6.0), vec2(12.9898,78.233)))*43758.5453), 60.0);
        float moonSpec = pow(md, 900.0) * 6.0 + pow(md, 60.0) * 0.6 + pow(md, 30.0) * glitter * 1.6;   // caminho de luz da lua
        moonSpec *= 1.0 - uCloud*0.85;
        vec3 deep = vec3(0.012, 0.035, 0.045), shallow = vec3(0.08, 0.1, 0.085);
        vec3 body = mix(shallow, deep, smoothstep(0.0, 4.0, vDepth));
        vec3 col = mix(body, skyC, fres) + vec3(0.85,0.9,1.0)*moonSpec;
        float a = mix(0.35, 0.94, smoothstep(0.0, 1.6, vDepth));
        a = max(a, fres);
        if (uUnder > 0.5) { col = vec3(0.04,0.09,0.1) + vec3(0.3,0.35,0.4)*pow(max(dot(-V, uMoon),0.0),20.0); a = 0.85; }
        gl_FragColor = vec4(col, a);
        #include <fog_fragment>
      }`,
  });
  Object.assign(mat.uniforms, waterUniforms);
  const lake = new THREE.Mesh(geo, mat); lake.renderOrder = 2;
  world.add(lake);

  // cachoeira: cortina de água descendo pelo paredão do planalto
  const W = POI.cachoeira, top = W.top + 0.4, bottom = Math.min(WATER_Y - 0.4, heightAt(W.x, W.z + 4)), height = top - bottom;
  const fallGeo = new THREE.PlaneGeometry(15, height, 20, 28);
  const fp = fallGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) { // curva: sai do topo e cai afastando do paredão
    const y = fp.getY(i), t = 1 - (y + height / 2) / height;
    fp.setZ(i, Math.pow(Math.max(0, t), 0.6) * 4.5 + Math.sin(fp.getX(i) * 0.9) * 0.3);
  }
  fallGeo.computeVertexNormals();
  const fallMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: `varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      #include <fog_pars_fragment>
      float h(float x){ return fract(sin(x*91.7)*43758.5); }
      float n1(float x){ float i=floor(x), f=fract(x); return mix(h(i), h(i+1.0), f*f*(3.0-2.0*f)); }
      void main(){
        float x = vUv.x*26.0, y = vUv.y;
        float streak = n1(x + n1(x*0.5)*3.0) * 0.6 + n1(x*3.1)*0.4;
        float flow = n1(x*1.7 + 11.0) ;
        float s = fract(y*3.0 + uTime*(1.1 + flow*0.6) + streak*2.0);
        float foam = smoothstep(0.35, 1.0, streak) * (0.55 + 0.45*sin(s*6.283));
        float wob = n1(y*4.0 + uTime*0.5)*0.08;
        float edge = smoothstep(0.0 + wob, 0.14 + wob, vUv.x) * smoothstep(1.0 - wob, 0.86 - wob, vUv.x);
        float mist = smoothstep(0.75, 1.0, 1.0 - y);                       // embaixo vira névoa branca
        float a = (0.35 + 0.6*foam + 0.3*mist) * edge * (0.75 + 0.25*smoothstep(0.0, 0.2, 1.0-y));
        vec3 col = mix(vec3(0.22,0.27,0.32), vec3(0.85,0.9,0.98), clamp(foam + mist*0.5, 0.0, 1.0));
        gl_FragColor = vec4(col, a);
        #include <fog_fragment>
      }`,
  });
  const fall = new THREE.Mesh(fallGeo, fallMat);
  fall.position.set(W.x, bottom + height / 2, W.z - 3.5);
  world.add(fall);
  // espuma e névoa na base
  const mistMat = new THREE.SpriteMaterial({ map: GLOW, color: 0x9aa6b8, transparent: true, opacity: 0.12, depthWrite: false });
  const spray = [];
  for (let i = 0; i < 48; i++) {
    const s = new THREE.Sprite(mistMat.clone());
    s.userData = { a: rnd() * 6.28, r: srand(0.5, 6), y: srand(0, 5), sp: srand(0.3, 0.8) };
    s.scale.setScalar(srand(4, 10)); world.add(s); spray.push(s);
  }
  const base = new THREE.Vector3(W.x, WATER_Y, W.z + 1);
  // espuma branca girando na água onde a cachoeira bate
  const foamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: `varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      #include <fog_pars_fragment>
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 c = vUv - 0.5; float r = length(c)*2.0, a = atan(c.y, c.x);
        float f = n2(vec2(a*4.0, r*6.0 - uTime*1.2)) * 0.6 + n2(vec2(a*9.0 + uTime*0.2, r*14.0 - uTime*2.0)) * 0.4;
        float k = smoothstep(1.0, 0.25, r) * smoothstep(0.35, 0.75, f);
        gl_FragColor = vec4(vec3(0.82, 0.87, 0.92), k*0.75);
        #include <fog_fragment>
      }`,
  });
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(22, 16).rotateX(-Math.PI / 2), foamMat);
  foam.position.set(W.x, WATER_Y + 0.05, W.z + 4); foam.renderOrder = 3; world.add(foam);
  return {
    lake, fall, base, top: new THREE.Vector3(W.x, top, W.z - 3.5),
    update(t) {
      waterUniforms.uTime.value = t; fallMat.uniforms.uTime.value = t; foamMat.uniforms.uTime.value = t;
      for (const s of spray) {
        const u = s.userData, k = (t * u.sp + u.a) % 1;
        s.position.set(base.x + Math.cos(u.a) * u.r * (0.6 + k), base.y + u.y * k + 0.3, base.z + Math.sin(u.a) * u.r * 0.6 + 1.5);
        s.material.opacity = 0.22 * Math.sin(k * Math.PI);
      }
    },
  };
}

// embaixo d'água: neblina verde-escura
const underFog = new THREE.FogExp2(0x0a1c1e, 0.18);
let savedFog = null;
export function setUnderwater(on) {
  if (on && scene.fog !== underFog) { savedFog = scene.fog; scene.fog = underFog; waterUniforms.uUnder.value = 1; }
  if (!on && scene.fog === underFog) { scene.fog = savedFog; waterUniforms.uUnder.value = 0; }
}
