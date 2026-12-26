// Types from the published declarations.
import type { Phenotype } from "../model/anny.ts"
import type { HairLength, HairProportions } from "../model/hair.ts"
import type { Likeness } from "../model/likeness.ts"
import type { OutfitId } from "../model/outfit.ts"

/** sRGB colour as "#rrggbb". */
export type Hex = `#${string}`;
export type BodyType = "auto" | "masculine" | "feminine";
export interface CharacterLook {
  /** "none" shows the fitted body in underwear: meant for internal use, not for display. */
  outfit: OutfitId;
}
export type LookOptions = Partial<CharacterLook>;
export interface CharacterColors {
  skin: Hex;
  eyes: Hex;
  hair: Hex;
  brows: Hex;
  /** null when no beard was found. */
  beard: Hex | null;
  /** The garment at the neck, from the face photo; null (or absent) for the outfit's own colour. */
  top?: Hex | null;
}
export interface HairChoice {
  /** `photo` is the hair read off the photo strand by strand; the rest are the catalogue's. */
  id: string;
  /** The catalogue's style nearest to the photo's hair. */
  closest: string;
  length: HairLength;
  /** How the style is stretched to match the photo's outline. */
  proportions: HairProportions;
  /** Every style the user can switch to. */
  options: {
    id: string;
    label: string;
    length: HairLength;
  }[];
}
export interface BodyChoice {
  type: BodyType;
  /** Every body the user can switch to. */
  options: {
    id: BodyType;
    label: string;
  }[];
  /** What the photos gave: every switch starts from it. */
  fitted: CharacterParams;
  /** A body photo measured the build, so a switch keeps it. */
  measured: boolean;
  /** Metres a switch keeps, when a body photo or `heightCm` gave them; null lets each body have its own. */
  stature: number | null;
}
export interface CharacterParams {
  phenotype: Phenotype;
  /** Face modifier values in [-1, 1], by label. */
  face: Record<string, number>;
}
export interface Character {
  /** glTF 2.0 binary: skinned body, eyes and hair, with every morph target and the fitted weights as defaults. */
  glb: Uint8Array;
  /** Morph target names of the body mesh, as in the GLB's `extras.targetNames`. */
  targetNames: string[];
  /** Fitted morph weights, aligned with `targetNames`. */
  weights: Float32Array;
  params: CharacterParams;
  colors: CharacterColors;
  hair: HairChoice;
  body: BodyChoice;
  look: CharacterLook & {
    outfits: OutfitId[];
  };
  /**
   * What the photo adds to the parameters: the head's shape, the skin, the hair and the glasses. It pictures the
   * person, as the GLB does: treat both as you would their photo. Opaque: keep it with the character, `restyle` needs
   * it. Null only in characters scanned by 0.1.
   */
  likeness: Likeness | null;
  /** 0..1 each; `hair` is how much the character's hair overlaps the photo's, seen from the front. */
  quality: {
    face: number;
    body: number | null;
    hair: number | null;
    warnings: string[];
  };
}
