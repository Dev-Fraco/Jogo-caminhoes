/** Vapor e poeira levantados pelos jatos na plataforma: partículas instanciadas, iluminadas pelo Sol. */
import * as THREE from 'three';

export class ExhaustSmoke {
  constructor(count) {
    this.count = count; this.next = 0; this.debt = 0;
    this.p = Array.from({ length: count }, () => ({ age: 1e9, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, seed: Math.random() }));
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.setAttribute('position', q.getAttribute('position'));
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
    this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.a); g.setAttribute('aLook', this.b);
    g.instanceCount = 0;
    this.uniforms = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() }, uSky: { value: 1 }, uGlow: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aPos; attribute vec2 aLook; varying vec2 vP; varying vec2 vLook; varying float vNear; varying mat3 vView;
        void main(){ vP=position.xy*2.0; vLook=aLook; vec4 m=modelViewMatrix*vec4(aPos.xyz,1.0); vNear=length(aPos.xz); m.xy+=position.xy*aPos.w; vView=mat3(viewMatrix); gl_Position=projectionMatrix*m; }`,
      fragmentShader: `varying vec2 vP; varying vec2 vLook; varying float vNear; varying mat3 vView; uniform vec3 uSun,uSunColor; uniform float uSky,uGlow;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){
          float s=vLook.y*37.0, r=length(vP), e=n(vP*2.2+s)*0.6+n(vP*5.3-s)*0.4;
          float a=smoothstep(1.0,0.15,r+(e-0.5)*0.75)*vLook.x; if(a<0.004) discard;
          vec3 N=normalize(vec3(vP+(e-0.5)*0.9,sqrt(max(0.05,1.0-r*r))));
          float l=0.42+0.58*max(0.0,dot(N,normalize(vView*uSun)));
          vec3 c=vec3(0.80,0.79,0.77)*(uSunColor*l*1.55+vec3(0.55,0.66,0.85)*uSky*0.55);
          c+=vec3(0.5,0.72,1.0)*uGlow*3.0*exp(-vNear*0.16);
          gl_FragColor=vec4(c,a); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh);
  }
  /** @param {number} power jatos 0–1; height altura da nave sobre a plataforma (m); center [x,z] dela no piso */
  update(dt, power, height, center, light) {
    const reach = Math.max(0, 1 - height / 55), rate = power * reach * this.count * 0.24;
    this.debt = Math.min(this.debt + rate * dt, this.count * 0.2);
    while (this.debt >= 1) {
      this.debt--;
      const q = this.p[this.next]; this.next = (this.next + 1) % this.count;
      const a = Math.random() * 7, v = (9 + Math.random() * 15) * (0.5 + 0.5 * power), r = 2 + Math.random() * 3 + height * 0.12;
      q.age = 0; q.life = 4 + Math.random() * 4.5; q.x = center[0] + Math.cos(a) * r; q.z = center[1] + Math.sin(a) * r * 1.6; q.y = 0.7;
      q.vx = Math.cos(a) * v; q.vz = Math.sin(a) * v; q.vy = 0.4 + Math.random() * 1.4; q.seed = Math.random();
    }
    let k = 0;
    for (const q of this.p) {
      if (q.age >= q.life) continue;
      q.age += dt; const d = Math.exp(-dt * 0.75);
      q.vx *= d; q.vz *= d; q.vy += dt * 0.35;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const f = q.age / q.life, size = 2.6 + 13 * Math.sqrt(f);
      this.a.setXYZW(k, q.x, q.y + size * 0.24, q.z, size);
      this.b.setXY(k, Math.min(1, q.age * 5) * (1 - f) ** 1.4 * 0.62, q.seed); k++;
    }
    this.mesh.geometry.instanceCount = k; this.active = k > 0;
    if (!k) return;
    this.a.needsUpdate = this.b.needsUpdate = true;
    this.uniforms.uSun.value.set(...light.sunDirection); this.uniforms.uSunColor.value.setRGB(...light.sun); this.uniforms.uSky.value = light.sky; this.uniforms.uGlow.value = power * reach;
  }
}
