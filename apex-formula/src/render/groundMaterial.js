import { ClampToEdgeWrapping, RepeatWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RedFormat, SRGBColorSpace, Texture, UnsignedByteType } from 'three';
import { PUDDLE_METERS, PUDDLE_SIZE, puddleMap } from '../weather/puddles.js';
import { makeAsphalt, makeGrass } from './textures.js';

/**
 * Solo do circuito: a foto aérea dá a cor real em escala de metros e as texturas procedurais dão o detalhe de perto.
 * A máscara de solo escolhe entre detalhe de grama e de asfalto. De longe os mipmaps do detalhe viram cor média e só a foto aparece.
 */
export function makeGroundMaterials({ photo, surface, sizeX, sizeZ, quality }) {
  const photoMap = new Texture(photo);
  Object.assign(photoMap, {
    colorSpace: SRGBColorSpace, flipY: false, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping,
    minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: quality.anisotropy, needsUpdate: true,
  });
  const paved = new DataTexture(surface.kinds.map((k) => (k > 0 ? 255 : 0)), surface.width, surface.height, RedFormat, UnsignedByteType);
  Object.assign(paved, { minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true });
  // O mesmo mapa que a física consulta: onde brilha é onde o pneu flutua.
  const puddles = new DataTexture(Uint8Array.from(puddleMap(), (v) => v * 255), PUDDLE_SIZE, PUDDLE_SIZE, RedFormat, UnsignedByteType);
  Object.assign(puddles, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true });
  /** x: água fora do trilho; y: no trilho (mm). */
  const water = { value: [0, 0] };
  const options = { size: quality.textureSize, anisotropy: quality.anisotropy };
  const asphalt = makeAsphalt(options);
  const grass = makeGrass(options);

  /** @param {{ road: boolean }} kind `road` esconde da foto as linhas e marcas claras, que na pista são desenhadas à parte. */
  const make = ({ road }) => {
    const material = new MeshStandardMaterial({ map: asphalt.map, normalMap: asphalt.normalMap, roughness: road ? 0.86 : 0.95, metalness: 0 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        photoMap: { value: photoMap }, pavedMap: { value: paved }, grassMap: { value: grass.map }, areaSize: { value: [sizeX, sizeZ] }, puddleMap: { value: puddles }, water,
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vGround;${road ? '\nattribute float groove;\nvarying float vGroove;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGround = position.xz;${road ? '\nvGroove = groove;' : ''}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vGround;
          uniform sampler2D photoMap, pavedMap, grassMap;
          uniform sampler2D puddleMap;
          uniform vec2 areaSize, water;
          ${road ? 'varying float vGroove;' : ''}`)
        .replace('#include <map_fragment>', `
          vec2 areaUv = vGround / areaSize + 0.5;
          vec3 photo = texture2D( photoMap, areaUv ).rgb;
          float pavedness = ${road ? '1.0' : 'texture2D( pavedMap, areaUv ).r'};
          const vec3 L = vec3( 0.333 );
          float fineAsphalt = dot( texture2D( map, vMapUv ).rgb, L ) / max( 0.002, dot( textureLod( map, vMapUv, 12.0 ).rgb, L ) );
          vec2 grassUv = vMapUv * 0.55;
          float fineGrass = dot( texture2D( grassMap, grassUv ).rgb, L ) / max( 0.002, dot( textureLod( grassMap, grassUv, 12.0 ).rgb, L ) );
          ${road ? `
          float light = dot( photo, L );
          photo *= min( 1.0, 0.2 / max( light, 0.001 ) );
          photo = mix( vec3( dot( photo, L ) ), photo, 0.45 );` : ''}
          // A textura fina só vale de perto; longe, a repetição dela apareceria como um tecido.
          float near = 1.0 - smoothstep( 12.0, 90.0, length( vViewPosition ) );
          fineAsphalt = mix( 1.0, fineAsphalt, near );
          fineGrass = mix( 1.0, fineGrass, near );
          diffuseColor.rgb *= photo * ${road ? '0.54' : '0.72'} * mix( mix( 1.0, fineGrass, 0.85 ), fineAsphalt, pavedness );
          float groove = ${road ? 'clamp( vGroove, 0.0, 1.0 )' : '0.0'};
          // Borracha deixada pelos carros escurece o trilho.
          diffuseColor.rgb *= 1.0 - 0.2 * groove;
          float film = mix( water.x, water.y, groove );
          float pool = texture2D( puddleMap, vGround / ${PUDDLE_METERS.toFixed(1)} ).r;
          float depth = film * ( 0.7 + 1.5 * pool * min( 1.0, film ) );
          float damp = smoothstep( 0.0, 0.25, depth ) * mix( 0.55, 1.0, pavedness );
          float mirror = smoothstep( 0.7, 2.6, depth ) * pavedness;
          diffuseColor.rgb *= 1.0 - 0.45 * damp;`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = mix( roughness, 0.5, damp * pavedness );
          roughnessFactor = mix( roughnessFactor, 0.08, mirror );`)
        // O reflexo do céu não conhece árvores nem muros: em ângulo rasante a pista inteira viraria um espelho branco.
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          material.specularF90 = mix( 1.0, mix( 0.14, 0.42, mirror ), damp );`)
        .replace('#include <normal_fragment_maps>', `
          vec3 smoothNormal = normal;
          #include <normal_fragment_maps>
          normal = normalize( mix( smoothNormal, normal, near * ( 0.25 + 0.75 * pavedness ) * ( 1.0 - 0.9 * mirror ) ) );`);
    };
    material.customProgramCacheKey = () => `ground:${road}`;
    return material;
  };
  const offset = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  const textures = [photoMap, paved, puddles, ...Object.values(asphalt), ...Object.values(grass)];
  return {
    terrain: make({ road: false }),
    road: Object.assign(make({ road: true }), offset),
    /** Acostamento: mesma aparência do terreno, mas na malha fina que encosta no asfalto. */
    shoulder: Object.assign(make({ road: false }), offset),
    /** Água na pista (mm), fora do trilho e nele. */
    setWater(all, line) { water.value = [all, line]; },
    dispose: () => textures.forEach((t) => t.dispose()),
  };
}
