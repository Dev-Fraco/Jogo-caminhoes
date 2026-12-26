/* Biblioteca mínima compartilhada pelos três jogos. */
typedef unsigned char u8;
typedef signed char s8;
typedef unsigned int u16;

#define PPU_MASK  (*(volatile u8*)0x2001)
#define PPU_STAT  (*(volatile u8*)0x2002)
#define PPU_ADDR  (*(volatile u8*)0x2006)
#define PPU_DATA  (*(volatile u8*)0x2007)
#define APU       ((volatile u8*)0x4000)

#define J_A 0x80
#define J_B 0x40
#define J_START 0x10
#define J_UP 0x08
#define J_DOWN 0x04
#define J_LEFT 0x02
#define J_RIGHT 0x01

extern u8 oam[256];
extern u8 vq[120];
extern u8 vqn, scroll_y, mask;
#pragma zpsym("vqn")
#pragma zpsym("scroll_y")
#pragma zpsym("mask")
void frame_wait(void);
u8 pad_read(void);

static u8 pad, padnew, padold, tick_, oi;
static u16 seed = 0xACE1;
static u8 dig[5];
static u8 mstep, mtimer, music_on;

/* Música de cada jogo: 32 passos, nota 0 = pausa. Definidas no próprio jogo. */
extern const u8 mel[32];
extern const u8 bas[32];
extern const u8 mspeed;

/* Períodos do NTSC de C3 (1) até B5 (36) */
static const u16 per[37] = { 0,
 853,805,760,717,677,639,603,569,537,507,478,451,
 426,402,379,358,338,319,301,284,268,253,239,225,
 213,201,189,179,169,159,150,142,134,126,119,112 };

static u8 rnd(void) {
  if (seed & 1) seed = (seed >> 1) ^ 0xB400; else seed >>= 1;
  if (seed & 1) seed = (seed >> 1) ^ 0xB400; else seed >>= 1;
  if (seed & 1) seed = (seed >> 1) ^ 0xB400; else seed >>= 1;
  return (u8)seed ^ (u8)(seed >> 8);
}

static void put(u16 addr, u8 v) { /* durante o jogo, via fila */
  static u8 i;
  if (vqn >= 40) frame_wait();
  i = vqn + vqn + vqn;
  vq[i] = addr >> 8; vq[i + 1] = (u8)addr; vq[i + 2] = v;
  ++vqn;
}
static void at(u16 addr) { PPU_ADDR = addr >> 8; PPU_ADDR = (u8)addr; } /* com a tela desligada */
static void text(u8 x, u8 y, const char* s) {
  at(0x2000 + ((u16)y << 5) + x);
  while (*s) PPU_DATA = *s++;
}
static void textq(u8 x, u8 y, const char* s) {
  static u16 a;
  a = 0x2000 + ((u16)y << 5) + x;
  while (*s) put(a++, *s++);
}
static void digits(u16 v) {
  static u8 i;
  for (i = 5; i; ) { dig[--i] = '0' + v % 10; v /= 10; }
}

static void spr(u8 x, u8 y, u8 t, u8 a) {
  oam[oi] = y - 1; oam[oi + 1] = t; oam[oi + 2] = a; oam[oi + 3] = x;
  oi += 4;
}
static void spr_end(void) { while (oi) { oam[oi] = 0xFF; oi += 4; } }

static void screen_off(void) { mask = 0; frame_wait(); }
static void screen_on(void) { scroll_y = 0; oi = 0; do { oam[oi] = 0xFF; oi += 4; } while (oi); mask = 0x1E; padnew = 0; frame_wait(); }
static void fill(u8 tile, u8 attr) {
  static u16 i;
  at(0x2000);
  for (i = 0; i < 960; ++i) PPU_DATA = tile;
  for (i = 0; i < 64; ++i) PPU_DATA = attr;
}
static void palette(const u8* p) {
  static u8 i;
  at(0x3F00);
  for (i = 0; i < 32; ++i) PPU_DATA = p[i];
  at(0);
}

/* Efeitos: pulso 1 e ruído. Música: pulso 2 e triângulo. */
static void beep(u16 period, u8 sweep) {
  APU[0] = 0x84; APU[1] = sweep; APU[2] = (u8)period; APU[3] = 0x08 | (period >> 8);
}
static void noise(u8 period, u8 decay) { APU[12] = decay; APU[14] = period; APU[15] = 0x08; }

static void music(void) {
  static u16 p;
  if (!music_on) { APU[8] = 0x80; APU[4] = 0x30; return; }
  if (mtimer) { --mtimer; return; }
  mtimer = mspeed;
  if (mel[mstep]) { p = per[mel[mstep]]; APU[4] = 0x43; APU[5] = 0; APU[6] = (u8)p; APU[7] = 0x08 | (p >> 8); }
  if (bas[mstep]) { p = per[bas[mstep]]; APU[8] = 0x18; APU[10] = (u8)p; APU[11] = 0x08 | (p >> 8); }
  mstep = (mstep + 1) & 31;
}

/* Um quadro: envia o vídeo, toca a música e lê o controle */
static void tick(void) {
  spr_end();
  frame_wait();
  oi = 0;
  music();
  ++tick_;
  padold = pad; pad = pad_read(); padnew = pad & ~padold;
}
static void wait_start(void) {
  do { tick(); rnd(); } while (!(padnew & (J_START | J_A)));
  seed ^= tick_; if (!seed) seed = 0xACE1;
}
static void pause_check(void) {
  if (!(padnew & J_START)) return;
  music_on = 0; music(); 
  do { frame_wait(); padold = pad; pad = pad_read(); padnew = pad & ~padold; } while (!(padnew & J_START));
  music_on = 1;
}
