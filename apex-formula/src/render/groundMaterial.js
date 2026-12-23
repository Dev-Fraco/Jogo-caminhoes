import { ClampToEdgeWrapping, RepeatWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RedFormat, SRGBColorSpace, Texture, UnsignedByteType } from 'three';
import { PUDDLE_METERS, PUDDLE_SIZE, puddleMap } from '../weather/puddles.js';


/**
 * Solo do circuito: a foto aérea dá a cor real em escala de metros; fotos de grama e de asfalto dão o detalhe, em três escalas
 * para não parecer tecido repetido. A máscara de solo escolhe entre os dois, com a borda refeita nítida em qualquer distância.
 */
export function makeGroundMaterials({ photo, surface, sizeX, sizeZ, quality, textures: { asphalt: asphaltImage, asphaltNormal, grass: grassImage } }) {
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
  const tile = (image, color) => {
    const t = new Texture(image);
    return Object.assign(t, { flipY: false, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: quality.anisotropy, needsUpdate: true }, color ? { colorSpace: SRGBColorSpace } : {});
  };
  const asphalt = { map: tile(asphaltImage, true), normalMap: tile(asphaltNormal, false) };
  const grass = { map: tile(grassImage, true) };

  /** @param {{ road: boolean }} kind `road` esconde da foto as linhas e marcas claras, que na pista são desenhadas à parte. */
  const make = ({ road }) => {
    const material = new MeshStandardMaterial({ map: asphalt.map, normalMap: asphalt.normalMap, roughness: road ? 0.86 : 0.95, metalness: 0 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        photoMap: { value: photoMap }, pavedMap: { value: paved }, grassMap: { value: grass.map }, areaSize: { value: [sizeX, sizeZ] }, puddleMap: { value: puddles }, water,
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vGround;${road ? '\nattribute float groove, border;\nvarying float vGroove, vBorder;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGround = position.xz;${road ? '\nvGroove = groove;\nvBorder = border;' : ''}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vGround;
          uniform sampler2D photoMap, pavedMap, grassMap;
          uniform sampler2D puddleMap;
          uniform vec2 areaSize, water;
          ${road ? 'varying float vGroove, vBorder;' : ''}`)
        .replace('#include <map_fragment>', `
          vec2 areaUv = vGround / areaSize + 0.5;
          vec3 photo = texture2D( photoMap, areaUv ).rgb;
          float pavedness = ${road ? '1.0' : 'texture2D( pavedMap, areaUv ).r'};
          ${road ? '' : `float rim = max( 0.06, fwidth( pavedness ) * 0.7 );
          pavedness = smoothstep( 0.5 - rim, 0.5 + rim, pavedness );`}
          const vec3 L = vec3( 0.333 );
          float fineAsphalt = dot( texture2D( map, vMapUv ).rgb, L ) / max( 0.002, dot( textureLod( map, vMapUv, 12.0 ).rgb, L ) );
          vec2 grassUv = vMapUv * 0.55;
          vec3 grassMean = textureLod( grassMap, grassUv, 12.0 ).rgb;
          float grassLight = max( 0.002, dot( grassMean, L ) );
          float fineGrass = dot( texture2D( grassMap, grassUv ).rgb, L ) / grassLight;
          // Manchas de 13 m e de 60 m: é o que dá textura ao chão na distância em que se olha pilotando.
          vec3 patchA = texture2D( grassMap, grassUv * 0.22 ).rgb;
          vec3 patchB = texture2D( grassMap, grassUv.yx * 0.047 ).rgb;
          float patches = 0.5 * ( dot( patchA, L ) + dot( patchB, L ) ) / grassLight;
          float worn = dot( texture2D( map, vMapUv.yx * 0.13 ).rgb, L ) / max( 0.002, dot( textureLod( map, vMapUv, 12.0 ).rgb, L ) );
          ${road ? `
          float light = dot( photo, L );
          photo *= min( 1.0, 0.2 / max( light, 0.001 ) );
          photo = mix( vec3( dot( photo, L ) ), photo, 0.3 );` : `
          float bright = dot( photo, L );
          // Grama: metade da cor vem da foto aérea, metade de um verde vivo com a mesma claridade.
          vec3 lawn = mix( photo, vec3( 0.62, 1.0, 0.3 ) * bright * 1.35, 0.5 );
          // Área de escape: a tinta volta a ter a cor forte que a foto do alto desbotou.
          vec3 tarmac = max( vec3( 0.0 ), mix( vec3( bright ), photo, 1.25 ) );
          photo = mix( lawn, tarmac, pavedness );`}
          // A textura fina só vale de perto; longe, a repetição dela apareceria como um tecido.
          float near = 1.0 - smoothstep( 25.0, 140.0, length( vViewPosition ) );
          fineAsphalt = mix( 1.0, fineAsphalt, near * 0.6 );
          fineGrass = mix( 1.0, fineGrass, near );
          diffuseColor.rgb *= photo * ${road ? '0.54' : '0.72'} * mix( mix( 1.0, fineGrass, 0.9 ) * mix( 1.0, patches, 0.9 ), fineAsphalt * mix( 1.0, worn, 0.8 ), pavedness );
          float groove = ${road ? 'clamp( vGroove, 0.0, 1.0 )' : '0.0'};
          // Borracha deixada pelos carros escurece o trilho.
          diffuseColor.rgb *= 1.0 - 0.3 * groove;
          ${road ? `
          // Faixa branca da borda: 15 cm de verdade, mas nunca mais fina que um pixel e meio, para a curva aparecer desde longe.
          float line = max( 0.15, min( 0.9, fwidth( vBorder ) * 1.6 ) );
          float soft = min( 0.5, fwidth( vBorder ) );
          float white = 1.0 - smoothstep( line - soft * 0.5, line + soft * 0.5, vBorder );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.66 ), white );` : ''}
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
