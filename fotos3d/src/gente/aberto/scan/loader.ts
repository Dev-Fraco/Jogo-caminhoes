// Fotos para 3D: every file comes inside the app, so the original's CDN addresses, retries and hashes are gone.
export type AssetId = "loader" | "loaderClassic" | "wasm" | "wasmClassic" | "face" | "pose" | "hairs" | "parts" | "anny" | "hair" | "corpo"
const files: Record<AssetId, string> = { loader: "vision_wasm_module_internal.js", loaderClassic: "vision_wasm_internal.js", wasm: "vision_wasm_module_internal.wasm", wasmClassic: "vision_wasm_internal.wasm", face: "face_landmarker.task", pose: "pose_landmarker_full.task", hairs: "hair_segmenter.tflite", parts: "selfie_multiclass_256x256.tflite", anny: "anny.bin", hair: "hair.bin", corpo: "corpo.bin" }

export const assetUrl = (base: string, id: AssetId) => new URL(files[id], base).href
export async function fetchAsset(base: string, id: AssetId): Promise<ArrayBuffer> {
  const r = await fetch(assetUrl(base, id))
  if (!r.ok) throw new Error(`Faltou um arquivo do app (${files[id]}).`)
  return r.arrayBuffer()
}
