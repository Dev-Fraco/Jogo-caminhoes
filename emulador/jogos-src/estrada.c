/* Estrada: leve o caminhão o mais longe que der, desviando do trânsito. */
#include "lib.h"
const u8 mspeed = 7;
const u8 mel[32] = { 13,0,17,20, 25,0,20,17, 18,0,22,25, 30,0,25,22, 20,0,24,27, 32,0,27,24, 25,24,22,20, 18,17,15,0 };
const u8 bas[32] = { 1,0,8,0, 1,0,8,0, 6,0,13,0, 6,0,13,0, 8,0,15,0, 8,0,15,0, 1,0,8,0, 6,0,8,0 };
static const u8 pal[32] = {
  0x0F,0x00,0x10,0x30, 0x0F,0x19,0x29,0x39, 0x0F,0x16,0x27,0x30, 0x0F,0x00,0x28,0x30,
  0x0F,0x16,0x10,0x30, 0x0F,0x12,0x21,0x30, 0x0F,0x28,0x18,0x30, 0x0F,0x14,0x24,0x30 };

#define N 4
#define OFF 0xF8
static u8 cx[N], cy[N], ct[N], cp[N];
static u8 fx, fy, px, py, lives, fuel, ftimer, speed, sub, inv, i, t, x, dy, flash;
static u16 dist, best;
static u8 dsub;
static u8 gap;

static void draw_road(void) {
  static u8 r, c, k, m, d; /* k, m e d espalham o mato e as faixas sem usar divisão */
  k = m = d = 0;
  for (r = 0; r < 30; ++r) {
    at(0x2000 + ((u16)r << 5));
    for (c = 0; c < 32; ++c) {
      k += 7; if (k >= 23) k -= 23;
      m += 3; if (m >= 31) m -= 31;
      if (c < 8 || c > 23) t = !k ? 0x61 : !m ? 0x62 : 0x60;
      else if (c == 8) t = 0x63; else if (c == 23) t = 0x64;
      else if ((c == 11 || c == 15 || c == 19) && d < 3) t = 0x66;
      else t = 0x65;
      PPU_DATA = t;
    }
    if (++d == 6) d = 0;
    m += 11; if (m >= 31) m -= 31;
  }
  /* paletas: laterais verdes, estrada cinza */
  at(0x23C0);
  for (r = 0; r < 64; ++r) { c = r & 7; PPU_DATA = c < 2 || c > 5 ? 0x55 : 0; }
}

static void block(u8 bx, u8 by, u8 tile, u8 rows, u8 attr) {
  static u8 r, yy;
  yy = by;
  for (r = rows; r; --r) {
    if (yy < 0xEF) { spr(bx, yy, tile, attr); spr(bx + 8, yy, tile + 1, attr); }
    tile += 2; yy += 8;
  }
}

static u8 hit(u8 ax, u8 ay, u8 ah) {
  if (ay >= 0xF0) return 0;
  dy = ax > px ? ax - px : px - ax;
  if (dy > 13) return 0;
  return ay + ah > py + 3 && ay < py + 29;
}

static void spawn(void) {
  for (i = 0; i < N; ++i) if (cy[i] >= 0xF0) {
    cx[i] = 65 + ((rnd() & 3) << 5) + (rnd() & 15);
    cy[i] = 0; cp[i] = 1 + rnd() % 3; ct[i] = 1 + (rnd() & 1);
    return;
  }
}

static void hud(void) {
  digits(dist);
  for (i = 0; i < 5; ++i) spr(8 + (i << 3), 16, dig[i], 2);
  /* barra de combustível na direita */
  spr(208, 28, 0x6E, 2);
  x = 216;
  for (i = 0; i < 4; ++i) { t = fuel > (i << 6) + 32 ? 0x6A : fuel > (i << 6) ? 0x6B : 0x6C; spr(x, 28, t, fuel < 64 && tick_ & 8 ? 0 : 2); x += 8; }
  for (i = 0; i < lives; ++i) spr(216 + (i << 3), 16, 0x6D, 0);
}

static void play(void) {
  for (i = 0; i < N; ++i) cy[i] = OFF;
  fy = OFF; px = 120; py = 176; lives = 3; fuel = 255; dist = 0; speed = 28; inv = 60; gap = 30; ftimer = 0; sub = 0; dsub = 0; flash = 0;
  music_on = 1;
  for (;;) {
    pause_check();
    if (pad & J_LEFT && px > 65) px -= 2;
    if (pad & J_RIGHT && px < 175) px += 2;
    if (pad & J_UP && py > 80) py -= 1;
    if (pad & J_DOWN && py < 196) py += 2;

    /* velocidade em 1/16 de pixel; A acelera, B freia */
    t = speed;
    if (pad & J_A) t += 16;
    if (pad & J_B) t -= 10;
    sub += t; dy = sub >> 4; sub &= 15;
    scroll_y = scroll_y >= dy ? scroll_y - dy : scroll_y + 240 - dy;
    dsub += dy;
    if (dsub >= 16) { dsub -= 16; ++dist; if (!(dist & 31) && speed < 80) speed += 3; }

    t = dy;
    for (i = 0; i < N; ++i) if (cy[i] < 0xF0) {
      cy[i] += t - ((tick_ & 1) && t > 1 ? 1 : 0);
      if (cy[i] >= 0xE8) cy[i] = OFF;
    }
    if (fy < 0xF0) { fy += t; if (fy >= 0xE8) fy = OFF; }
    if (gap > t) gap -= t; else {
      spawn();
      gap = 112 - speed + (rnd() & 31);
      if (fy >= 0xF0 && !(rnd() & 3)) { fy = 0; fx = 72 + (rnd() & 96); }
    }

    if (++ftimer >= 7) { ftimer = 0; if (fuel) --fuel; }
    if (inv) --inv;
    if (hit(fx, fy, 16)) { fy = OFF; fuel = fuel > 175 ? 255 : fuel + 80; beep(180, 0x8A); }
    if (!inv) for (i = 0; i < N; ++i) if (hit(cx[i], cy[i], 24)) {
      cy[i] = OFF; inv = 90; flash = 8; --lives; noise(0x0C, 0x06); break;
    }
    mask = flash ? 0x3E : 0x1E; if (flash) --flash;
    if (!(tick_ & 3) && !inv) { APU[12] = 0x31; APU[14] = 0x0E; APU[15] = 0x08; }
    if (!lives || !fuel) return;

    hud();
    if (!(inv & 4)) block(px, py, 0x70, 4, 0);
    for (i = 0; i < N; ++i) if (cy[i] < 0xF0) block(cx[i], cy[i], ct[i] == 1 ? 0x78 : 0x7E, 3, cp[i]);
    if (fy < 0xF0) block(fx, fy, 0x84, 2, 0);
    tick();
  }
}

void main(void) {
  for (;;) {
    screen_off(); palette(pal); draw_road();
    text(11, 6, " ESTRADA  ");
    text(9, 10, " DESVIE DO    ");
    text(9, 11, " TRANSITO E   ");
    text(9, 12, " PEGUE DIESEL ");
    text(9, 15, " APERTE START ");
    text(9, 23, " RECORDE ");
    digits(best); for (i = 0; i < 5; ++i) PPU_DATA = dig[i]; PPU_DATA = ' ';
    screen_on();
    music_on = 1;
    do { block(120, 144, 0x70, 4, 0); tick(); rnd(); } while (!(padnew & (J_START | J_A)));
    seed ^= tick_; if (!seed) seed = 1;
    screen_off(); palette(pal); draw_road(); screen_on();
    play();
    music_on = 0; music(); noise(0x0F, 0x0A); beep(400, 0x83);
    if (dist > best) best = dist;
    screen_off(); palette(pal); draw_road();
    text(9, 9, lives ? " SEM DIESEL   " : " FIM DE JOGO  ");
    text(9, 12, " PONTOS ");
    digits(dist); for (i = 0; i < 5; ++i) PPU_DATA = dig[i]; PPU_DATA = ' ';
    text(9, 14, " RECORDE");
    digits(best); for (i = 0; i < 5; ++i) PPU_DATA = dig[i]; PPU_DATA = ' ';
    text(9, 18, " APERTE START ");
    screen_on();
    for (i = 0; i < 40; ++i) tick();
    wait_start();
  }
}
