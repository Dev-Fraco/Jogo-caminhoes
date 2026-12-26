// Types from the published declarations (the source map leaves out type-only files).
import type { EncodedImage } from "../likeness/codec.ts"

export type Rgb = [number, number, number]
type V3 = [number, number, number]
/** Side of the hairline map. */
export const hairlineSize = 256

/** Lengths are in eye distances from the middle of the eyes, so they fit any head. */
export interface GlassesShape {
  halfWidth: number;
  bottom: number;
  top: number;
  /** Depth of the sheet from its middle to its end. */
  depth: Float32Array;
  /** Where an arm leaves the frame, and the ear it goes to, on the +x side. */
  arm: {
    from: V3;
    to: V3;
  };
  /** Linear. */
  color: V3;
}
export interface HairStrands {
  /** `guidePoints` points per strand, root first. */
  points: Float32Array;
  /** Brightness per point, relative to the hair's colour. */
  shades: Float32Array;
  /** 0 against the head, 1 on the outside, per strand. */
  layers: Float32Array;
  long: boolean;
  curly: boolean;
}
export interface PhotoSkin {
  color: EncodedImage;
  normal: EncodedImage;
}
export interface Likeness {
  /** The head's vertices, with their displacement from the fitted shape and their place in the texture. */
  vertices: Uint16Array;
  offsets: Float32Array;
  uvs: Float32Array;
  /** Displacement of the left and the right eye. */
  eyeOffsets: Float32Array;
  /** Weights of the expression in the photo. */
  expression: Float32Array;
  /** Where the eyes look, sideways and up, radians. */
  gaze: [number, number];
  /** The skin's colour, sRGB: another one tints the textures by the ratio. */
  tone: Rgb;
  /** How much of the scalp's colour shows, 0..255. */
  hairline: Uint8Array;
  hair: HairStrands | null;
  /** A beard long enough to hang; absent in characters scanned by 0.2.0. */
  beard?: HairStrands | null;
  glasses: (GlassesShape & {
    image: EncodedImage;
  }) | null;
  skin: PhotoSkin;
}
