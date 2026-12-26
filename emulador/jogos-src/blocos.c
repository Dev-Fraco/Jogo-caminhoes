/* Quebra-blocos com quatro fases e blocos que valem mais ou precisam de dois toques. */
#include "lib.h"
const u8 mspeed = 6;
const u8 mel[32] = { 25,0,25,29, 32,0,29,0, 27,0,27,30, 34,0,30,0, 25,0,29,32, 36,0,32,29, 34,32,30,29, 27,0,24,0 };
const u8 bas[32] = { 1,1,0,1, 1,0,8,0, 3,3,0,3, 3,0,10,0, 1,1,0,1, 1,0,8,0, 6,6,0,6, 8,0,8,0 };
static const u8 pal[32] = {
  0x0C,0x16,0x26,0x30, 0x0C,0x27,0x37,0x30, 0x0C,0x11,0x21,0x30, 0x0C,0x00,0x10,0x30,
  0x0C,0x16,0x10,0x30, 0x0C,0x16,0x27,0x30, 0x0C,0x16,0x27,0x30, 0x0C,0x16,0x27,0x30 };

#define COLS 14
#define ROWS 8
static u8 br[COLS * ROWS];
/* cada fase: 8 linhas; bit ligado = bloco (14 bits) */
static const u16 level[4][ROWS] = {
  { 0x0000,0x3FFF,0x3FFF,0x3FFF,0x3FFF,0x3FFF,0x0000,0x0000 },
  { 0x3333,0x3333,0x0CCC,0x0CCC,0x3333,0x3333,0x0CCC,0x0CCC },
  { 0x00C0,0x01E0,0x03F0,0x07F8,0x0FFC,0x1FFE,0x3FFF,0x3FFF },
  { 0x3FFF,0x2001,0x2FFD,0x2805,0x2BF5,0x2805,0x2FFD,0x3FFF } };
static u8 left, lives, lv, i, t, c, r, stuck, combo;
static int bx, by, vx, vy; /* 1/16 de pixel */
static int nb;
static u8 px, x, y;
static u16 score, best;

static void brick(u8 n, u8 kind) { /* 0 apaga, 1 normal, 2 reforçado */
  static u16 a;
  a = 0x2000 + 6 * 32 + 2 + ((u16)(n / COLS) << 5) + ((n % COLS) << 1);
  t = kind == 2 ? 0xAC : 0xAA;
  put(a, kind ? t : ' '); put(a + 1, kind ? t + 1 : ' ');
}
static void show(void) {
  digits(score); for (i = 0; i < 5; ++i) put(0x2000 + 2 * 32 + 9 + i, dig[i]);
  put(0x2000 + 2 * 32 + 22, '0' + lives); put(0x2000 + 2 * 32 + 30, '1' + lv);
}
static void setup(void) {
  static u16 bits;
  screen_off(); palette(pal); fill(' ', 0xFF);
  text(2, 2, "PONTOS 00000  VIDAS 0  FASE 0");
  for (r = 4; r < 30; ++r) { at(0x2001 + ((u16)r << 5)); PPU_DATA = 0xA9; at(0x201E + ((u16)r << 5)); PPU_DATA = 0xA9; }
  at(0x2001 + 4 * 32); for (i = 0; i < 30; ++i) PPU_DATA = 0xA9;
  left = 0; i = 0;
  for (r = 0; r < ROWS; ++r) {
    bits = level[lv & 3][r];
    at(0x2002 + ((u16)(r + 6) << 5));
    for (c = 0; c < COLS; ++c) {
      br[i] = 0;
      if (bits & 1) { br[i] = (r == 1 && lv) || r == 0 ? 2 : 1; ++left; }
      bits >>= 1;
      if (br[i] == 2) { PPU_DATA = 0xAC; PPU_DATA = 0xAD; } else if (br[i]) { PPU_DATA = 0xAA; PPU_DATA = 0xAB; } else { PPU_DATA = ' '; PPU_DATA = ' '; }
      ++i;
    }
  }
  /* uma cor para cada duas linhas de blocos */
  at(0x23C8); for (i = 0; i < 8; ++i) PPU_DATA = 0x0F;
  at(0x23D0); for (i = 0; i < 8; ++i) PPU_DATA = 0xA5;
  at(0x23D8); for (i = 0; i < 8; ++i) PPU_DATA = 0xF5;
  screen_on();
  show();
}
static void serve(void) { stuck = 1; px = 112; vx = 14; vy = -28 - (int)(lv << 1); combo = 0; }

/* devolve 1 se o ponto (x,y) da tela acertou um bloco */
static u8 strike(u8 sx, u8 sy) {
  if (sy < 48 || sy >= 112 || sx < 16 || sx >= 240) return 0;
  c = (sx - 16) >> 4; r = (sy - 48) >> 3;
  i = r * COLS + c;
  if (!br[i]) return 0;
  --br[i];
  if (!br[i]) { --left; if (combo < 8) ++combo; score += combo; }
  brick(i, br[i]);
  beep(300 - (combo << 5), 0x00); show();
  return 1;
}

static u8 play(void) { /* 1 = passou de fase, 0 = perdeu */
  serve();
  for (;;) {
    pause_check();
    if (pad & J_LEFT) px = px > 19 ? px - 3 : 16;
    if (pad & J_RIGHT) px = px < 205 ? px + 3 : 208;
    if (stuck) {
      bx = (int)(px + 13) << 4; by = 202 << 4;
      if (padnew & (J_A | J_B | J_UP)) { stuck = 0; if (px & 1) vx = -vx; beep(250, 0x8C); }
    } else {
      nb = bx + vx; x = nb >> 4; y = by >> 4;
      if (nb < 16 << 4 || x > 234) { vx = -vx; beep(500, 0); }
      else if (strike(vx > 0 ? x + 5 : x, y + 3)) vx = -vx;
      else bx = nb;
      nb = by + vy; x = bx >> 4; y = nb >> 4;
      if (y < 40) { vy = -vy; beep(500, 0); }
      else if (strike(x + 3, vy > 0 ? y + 5 : y)) vy = -vy;
      else by = nb;
      if (vy > 0 && y >= 203 && y < 212 && x + 5 >= px && x <= px + 32) {
        vy = -vy; combo = 0; beep(420, 0);
        vx = ((int)(x + 3) - (int)(px + 16)) * 2; /* o ângulo depende de onde bateu */
        if (vx > -4 && vx < 4) vx = vx < 0 ? -4 : 4;
        by = 202 << 4;
      }
      if (y > 228) {
        noise(0x0C, 0x07); --lives; show();
        if (!lives) return 0;
        for (i = 0; i < 40; ++i) tick();
        serve();
      }
      if (!left) return 1;
    }
    for (i = 0; i < 4; ++i) spr(px + (i << 3), 208, i == 0 ? 0xAE : i == 3 ? 0xB0 : 0xAF, 0);
    spr(bx >> 4, by >> 4, 0xB1, 0);
    tick();
  }
}

void main(void) {
  for (;;) {
    lv = 0; lives = 3;
    setup();
    screen_off();
    text(9, 16, "QUEBRA BLOCOS");
    text(9, 20, "APERTE START");
    text(9, 24, "RECORDE ");
    digits(best); for (i = 0; i < 5; ++i) PPU_DATA = dig[i];
    screen_on(); music_on = 1;
    wait_start();
    score = 0;
    for (;;) {
      setup(); music_on = 1;
      if (!play()) break;
      score += 50; beep(150, 0x8B);
      for (i = 0; i < 60; ++i) tick();
      ++lv; if (lv > 8) lv = 8;
      if (lives < 5) ++lives;
    }
    music_on = 0; music(); beep(500, 0x84);
    if (score > best) best = score;
    textq(10, 17, " FIM DE JOGO "); tick();
    textq(10, 19, " APERTE START "); tick();
    wait_start();
  }
}
