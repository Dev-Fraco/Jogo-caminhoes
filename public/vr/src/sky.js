// Céu noturno: estrelas, Via Láctea, nuvens que andam com o vento, relâmpagos, lua e aurora.
import { THREE, world, GLOW } from './core.js';

export const MOON_DIR = new THREE.Vector3(-0.45, 0.62, -0.64).normalize();

export const skyUniforms = {
  uTime: { value: 0 }, uWake: { value: 0 }, uMoon: { value: MOON_DIR },
  uCloud: { value: 0.15 }, uFlash: { value: 0 }, uWindT: { value: 0 },
};
export const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `varying vec3 vD; uniform float uTime, uWake, uCloud, uFlash, uWindT; uniform vec3 uMoon;
    float h31(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
    float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }
    vec3 starLayer(vec3 d, float scale, float density){
      vec3 p = d*scale; vec3 c = floor(p); float h = h31(c);
      if (h < 1.0-density) return vec3(0.0);
      vec3 sp = c + 0.5 + 0.4*(vec3(h31(c+1.7), h31(c+3.1), h31(c+5.3))-0.5);
      float dist = length(p - sp);
      float mag = pow(h31(c+9.1), 6.0);
      float tw = 0.75 + 0.25*sin(uTime*(2.0+h*6.0) + h*80.0);
      float core = smoothstep(0.16 + 0.18*mag, 0.0, dist);
      vec3 col = mix(vec3(0.75,0.82,1.0), vec3(1.0,0.86,0.7), h31(c+7.7));
      return col * core * (0.35 + 2.5*mag) * tw;
    }
    void main(){
      vec3 d = normalize(vD); float h = clamp(d.y, -0.2, 1.0);
      vec3 zen = mix(vec3(0.008,0.013,0.034), vec3(0.016,0.026,0.06), uWake);
      vec3 hor = mix(vec3(0.075,0.11,0.17), vec3(0.09,0.13,0.2), uWake);
      vec3 col = mix(hor, zen, pow(max(h,0.0), 0.45));
      float md = max(dot(d, uMoon), 0.0);
      vec3 n = normalize(vec3(0.35, 0.45, 0.82));
      float band = exp(-pow(dot(d, n)/0.2, 2.0));
      float clouds = fbm(d*5.0); float lanes = smoothstep(0.45, 0.75, fbm(d*9.0+3.0));
      vec3 night = col + vec3(0.08,0.085,0.11) * band * clouds * (1.0 - 0.75*lanes);
      float above = smoothstep(0.0, 0.12, d.y) * (1.0 - smoothstep(0.85, 1.0, md));
      night += (starLayer(d, 260.0, 0.06 + 0.10*band) + starLayer(d, 520.0, 0.05 + 0.12*band)*0.7) * above;
      // nuvens (cobrem estrelas e lua; relâmpago acende por dentro)
      vec2 cp = d.xz / max(d.y + 0.12, 0.05);
      float cl = fbm(vec3(cp*0.9 + vec2(uWindT, uWindT*0.4), uTime*0.01));
      float cover = smoothstep(1.0 - uCloud*1.05, 1.0 - uCloud*0.55, cl) * smoothstep(-0.05, 0.15, d.y);
      vec3 cloudCol = vec3(0.035,0.04,0.055) + vec3(0.09,0.1,0.13)*pow(md, 4.0) + vec3(0.55,0.6,0.75)*uFlash*(0.4+0.6*cl);
      vec3 c = mix(night, cloudCol, cover);
      c += (vec3(0.10,0.13,0.20) * pow(md, 12.0) + vec3(0.05,0.06,0.09) * pow(md, 3.0)) * (1.0 - cover*0.8);
      c += vec3(0.25,0.27,0.35) * uFlash * (1.0 - cover) * 0.4;
      gl_FragColor = vec4(c, 1.0); }`,
}));
sky.renderOrder = -2;
world.add(sky);

export const moonGroup = new THREE.Group();
export const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(12, 48, 24), new THREE.MeshBasicMaterial({ color: 0xe8ecf6, fog: false, transparent: true }));
const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x8898c0, transparent: true, opacity: 0.35, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
moonHalo.scale.setScalar(120);
moonGroup.add(moonHalo, moonMesh);
moonGroup.position.copy(MOON_DIR).multiplyScalar(650);
moonMesh.lookAt(0, 0, 0);
world.add(moonGroup);
export function setMoonVisibility(v) { moonMesh.material.opacity = v; moonHalo.material.opacity = 0.35 * v; }

export const aurora = new THREE.Mesh(new THREE.CylinderGeometry(500, 500, 200, 128, 1, true), new THREE.ShaderMaterial({
  side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `varying vec2 vUv; uniform float uTime, uAlpha;
    void main(){ float x = vUv.x*36.0;
      float w = sin(x*0.6+uTime*0.07)*0.5 + sin(x*1.37-uTime*0.05)*0.3 + sin(x*3.1+uTime*0.11)*0.12;
      float y = vUv.y + w*0.12;
      float base = smoothstep(0.05,0.2,y) * (1.0 - smoothstep(0.2,0.95,y));
      float rays = 0.55 + 0.45*pow(0.5+0.5*sin(x*9.0 + w*6.0 + uTime*0.25), 2.0);
      vec3 col = mix(vec3(0.15,1.0,0.45), vec3(0.55,0.25,0.9), smoothstep(0.35,1.0,y));
      gl_FragColor = vec4(col*base*rays*uAlpha*0.32, 1.0); }`,
}));
aurora.position.y = 180; aurora.visible = false;
world.add(aurora);
