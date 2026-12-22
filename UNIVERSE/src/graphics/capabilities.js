/** Detecção de recursos. WebGL 2 é obrigatório; WebGPU é só detectado (ver ADR-02). */
export function probeCapabilities() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return { webgl2: false };
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const caps = {
    webgl2: true, gpu,
    software: /swiftshader|llvmpipe|software|basic render/i.test(gpu),
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    hdr: !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')),
    webgpu: 'gpu' in navigator,
    touch: matchMedia('(pointer: coarse)').matches,
    mobile: /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent),
    cores: navigator.hardwareConcurrency || 4,
    memoryGB: navigator.deviceMemory || 4,
  };
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return caps;
}
