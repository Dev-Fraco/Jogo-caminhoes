/* Cobrinha: campo de 14x11 casas de 16x16 pixels. */
#include "lib.h"
const u8 mspeed = 11;
const u8 mel[32] = { 20,0,24,0, 27,0,24,0, 25,0,22,0, 18,0,22,0, 20,0,24,0, 27,0,32,0, 30,27,25,22, 24,0,0,0 };
const u8 bas[32] = { 8,0,0,0, 15,0,0,0, 6,0,0,0, 13,0,0,0, 8,0,0,0, 15,0,0,0, 6,0,8,0, 8,0,0,0 };
static const u8 pal[32] = {
  0x0F,0x0B,0x2A,0x30, 0x0F,0x0B,0x28,0x30, 0x0F,0x0B,0x16,0x30, 0x0F,0x0B,0x10,0x30,
  0x0F,0x09,0x28,0x30, 0x0F,0x16,0x27,0x30, 0x0F,0x16,0x27,0x30, 0x0F,0x16,0x27,0x30 };

#define W 14
#define H 11
#define CELLS 154
static u8 grid[CELLS];
static u8 ring[256];
static u8 attr[64]; /* cópia das paletas, 2 bits por casa */
static u8 head, tail, pos, dir, want, len, food, delay, i, t, nx, ny, grow, dead;
static u16 score, best;
static const s8 step_[4] = { -W, W, -1, 1 };

static void cell(u8 p, u8 tile) { /* desenha uma casa 2x2; a maçã usa a paleta vermelha */
  static u16 a;
  static u8 cx, cy, k, sh;
  cx = (p % W) + 1; cy = (p / W) + 3;
  k = ((cy >> 1) << 3) | (cx >> 1);
  sh = ((cy & 1) << 2) | ((cx & 1) << 1);
  attr[k] = (attr[k] & ~(3 << sh)) | (tile == 0x9C ? 2 << sh : 0);
  put(0x23C0 + k, attr[k]);
  a = 0x2000 + 6 * 32 + 2 + ((u16)(p / W) << 6) + ((p % W) << 1);
  put(a, tile); put(a + 1, tile + 1); put(a + 32, tile + 2); put(a + 33, tile + 3);
}
static u8 empty(u8 p) { return ((p / W) + (p % W)) & 1 ? 0x8C : 0x88; }

static void board(void) {
  static u8 r, c;
  fill(' ', 0);
  for (r = 0; r < 64; ++r) attr[r] = 0;
  for (r = 5; r < 29; ++r) {
    at(0x2001 + ((u16)r << 5));
    for (c = 0; c < 30; ++c) {
      if (r == 5 || r == 28 || !c || c == 29) t = 0xA8;
      else t = ((((r - 6) >> 1) + ((c - 1) >> 1)) & 1 ? 0x8C : 0x88) + (((r - 6) & 1) << 1) + ((c - 1) & 1);
      PPU_DATA = t;
    }
  }
}
static void place_food(void) {
  if (len >= CELLS - 1) return;
  do { food = rnd(); } while (food >= CELLS || grid[food]);
  cell(food, 0x9C);
}
static void show_score(void) {
  digits(score);
  for (i = 0; i < 5; ++i) put(0x2000 + 2 * 32 + 9 + i, dig[i]);
}
static u8 turn(void) { /* direção nova, sem permitir meia-volta */
  t = dir;
  if (padnew & J_UP) t = 0; else if (padnew & J_DOWN) t = 1;
  else if (padnew & J_LEFT) t = 2; else if (padnew & J_RIGHT) t = 3;
  else return want;
  return (t ^ 1) == dir ? want : t;
}

static void play(void) {
  for (i = 0; i < CELLS; ++i) grid[i] = 0;
  score = 0; len = 3; dir = want = 3; head = 2; tail = 0; grow = 0; dead = 0;
  pos = 5 * W + 5;
  for (i = 0; i < 3; ++i) { ring[i] = pos - 2 + i; grid[ring[i]] = 1; cell(ring[i], i == 2 ? 0x90 : 0xA0); }
  frame_wait();
  place_food(); show_score();
  music_on = 1;
  for (;;) {
    delay = score > 40 ? 6 : 14 - (u8)(score / 5);
    for (; delay; --delay) { tick(); pause_check(); want = turn(); }
    dir = want;
    nx = pos % W; ny = pos / W;
    if ((dir == 0 && !ny) || (dir == 1 && ny == H - 1) || (dir == 2 && !nx) || (dir == 3 && nx == W - 1)) return;
    t = pos + step_[dir];
    if (t != food) { /* a cauda sai antes da cabeça entrar */
      i = ring[tail++]; grid[i] = 0; cell(i, empty(i));
    } else grow = 1;
    if (grid[t]) return;
    cell(pos, 0xA0);
    pos = t; ring[++head] = pos; grid[pos] = 1;
    cell(pos, dir == 0 ? 0x94 : dir == 1 ? 0x98 : dir == 2 ? 0xA4 : 0x90);
    if (grow) {
      grow = 0; ++len; ++score; beep(200, 0x8B);
      if (len >= CELLS - 1) return;
      place_food(); show_score();
    }
  }
}

void main(void) {
  for (;;) {
    screen_off(); palette(pal); board();
    text(12, 9, " COBRINHA ");
    text(7, 13, " COMA AS MACAS    ");
    text(7, 14, " E NAO BATA       ");
    text(9, 18, " APERTE START ");
    screen_on(); music_on = 1;
    wait_start();
    screen_off(); palette(pal); board();
    text(2, 2, "PONTOS 00000   RECORDE ");
    digits(best); for (i = 0; i < 5; ++i) PPU_DATA = dig[i];
    screen_on();
    play();
    music_on = 0; music(); noise(0x0D, 0x08); beep(500, 0x84);
    if (score > best) best = score;
    for (i = 0; i < 30; ++i) tick();
    textq(10, 14, " FIM DE JOGO "); tick();
    textq(9, 16, " APERTE START "); tick();
    wait_start();
  }
}
