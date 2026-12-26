// Roda as ROMs de teste públicas no núcleo de Game Boy. Uso: node gb.mjs <pasta>
// Baixe de github.com/retrio/gb-test-roms: cpu_instrs, instr_timing, mem_timing, halt_bug, cgb_sound (.gb)
import { readFileSync } from 'node:fs';
await import('../gb.js');
for (const [name, frames] of [['cpu_instrs', 3600], ['instr_timing', 300], ['mem_timing', 400], ['halt_bug', 300], ['cgb_sound', 2400]]) {
  const gb = new globalThis.GB(new Uint8Array(readFileSync(`${process.argv[2]}/${name}.gb`)));
  for (let i = 0; i < frames; i++) gb.frame();
  const screen = String.fromCharCode(...gb.vram.subarray(0x1800, 0x1c00));
  const ok = /Passed/.test(screen + gb.serialText);
  console.log(name, ok ? 'ok' : 'FALHOU');
  if (!ok) process.exitCode = 1;
}
