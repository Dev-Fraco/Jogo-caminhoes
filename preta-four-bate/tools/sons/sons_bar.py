#!/usr/bin/env python3
"""Gera por síntese os sons do ambiente do bar (assets/sons/amb_*.wav):
chuva (loop), trovão, goteira, grilo (loop), moto passando, copo no balcão, ventilador
rangendo, latido, miado, garrafa caindo e gole. Uso: python3 tools/sons/sons_bar.py"""
import os
import numpy as np
from scipy.signal import butter, lfilter
import soundfile as sf

HZ = 22050
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(RAIZ, "assets", "sons")
rng = np.random.default_rng(7)


def t(d):
    return np.arange(int(d * HZ)) / HZ


def filt(x, lo=None, hi=None, ordem=2):
    if lo and hi:
        b, a = butter(ordem, [lo / (HZ / 2), hi / (HZ / 2)], "band")
    elif lo:
        b, a = butter(ordem, lo / (HZ / 2), "high")
    else:
        b, a = butter(ordem, hi / (HZ / 2), "low")
    return lfilter(b, a, x)


def env(n, ataque, queda):
    e = np.ones(n)
    a = max(1, int(ataque * HZ))
    e[:a] = np.linspace(0, 1, a)
    e *= np.exp(-np.arange(n) / (queda * HZ))
    return e


def salvar(nome, x, pico=0.85):
    x = x / (np.abs(x).max() + 1e-9) * pico
    sf.write(os.path.join(OUT, nome + ".wav"), x.astype(np.float32), HZ, subtype="PCM_16")
    print(nome, round(len(x) / HZ, 2), "s")


def loop_suave(x, cruz=0.5):
    """Emenda o fim no começo (crossfade) pra tocar em loop sem estalo."""
    c = int(cruz * HZ)
    ini, fim = x[:c], x[-c:]
    k = np.linspace(0, 1, c)
    x = x[c:-c].copy() if len(x) > 3 * c else x
    misto = fim * (1 - k) + ini * k
    return np.concatenate([misto, x])


# chuva no telhado de telha: ruído filtrado + muitos pingos
def chuva():
    d = 12.0
    n = int(d * HZ)
    base = filt(rng.normal(0, 1, n), 400, 6000) * 0.35
    base += filt(rng.normal(0, 1, n), None, 500) * 0.25
    pingos = np.zeros(n)
    for _ in range(int(d * 90)):
        i = rng.integers(0, n - 400)
        f = rng.uniform(1500, 5000)
        k = t(0.012)
        pingos[i:i + len(k)] += np.sin(2 * np.pi * f * k) * np.exp(-k * 400) * rng.uniform(0.1, 0.5)
    salvar("amb_chuva", loop_suave(base + pingos), 0.7)


def trovao():
    d = 4.5
    n = int(d * HZ)
    x = filt(rng.normal(0, 1, n), None, 180, 3) * env(n, 0.05, 1.4)
    estalo = filt(rng.normal(0, 1, n), 200, 2500) * env(n, 0.005, 0.12) * 0.6
    ronco = np.zeros(n)
    for _ in range(6):
        i = rng.integers(int(0.3 * HZ), n - int(0.8 * HZ))
        k = np.arange(n - i)
        ronco[i:] += filt(rng.normal(0, 1, n - i), None, 120) * np.exp(-k / (0.6 * HZ)) * rng.uniform(0.3, 0.8)
    salvar("amb_trovao", x + estalo + ronco)


def goteira():
    k = t(0.25)
    f = 900 * np.exp(-k * 3) + 600
    x = np.sin(2 * np.pi * np.cumsum(f) / HZ) * np.exp(-k * 28)
    x += filt(rng.normal(0, 1, len(k)), 1000, 4000) * np.exp(-k * 120) * 0.3
    salvar("amb_goteira", x, 0.5)


def grilo():
    d = 8.0
    n = int(d * HZ)
    x = np.zeros(n)
    pos = 0.0
    while pos < d - 0.5:
        # trinado: 3 a 5 pulsos de 4,5 kHz
        for p in range(rng.integers(3, 6)):
            i = int((pos + p * 0.045) * HZ)
            k = t(0.025)
            x[i:i + len(k)] += np.sin(2 * np.pi * 4500 * k) * np.sin(np.pi * k / 0.025) ** 2
        pos += rng.uniform(0.45, 0.9)
    x2 = np.roll(x, int(1.7 * HZ)) * 0.5  # outro grilo mais longe
    salvar("amb_grilo", loop_suave(x + x2, 0.3), 0.35)


def moto():
    d = 5.0
    k = t(d)
    # passa da esquerda pra direita: chega, efeito doppler, vai embora
    meio = d * 0.45
    dop = 1.0 + 0.12 * np.tanh((meio - k) * 1.5)
    f = 42 * dop * (1 + 0.04 * np.sin(2 * np.pi * 0.7 * k))
    fase = 2 * np.pi * np.cumsum(f) / HZ
    x = np.sign(np.sin(fase)) * 0.5 + np.sin(2 * fase) * 0.3 + np.sin(3 * fase) * 0.2
    x = filt(x, None, 900) + filt(rng.normal(0, 1, len(k)), 300, 1500) * 0.05
    vol = 1.0 / (1.0 + ((k - meio) * 1.6) ** 2)
    salvar("amb_moto", x * vol, 0.6)


def copo():
    k = t(0.6)
    x = np.zeros(len(k))
    for f, a, q in [(2400, 1.0, 9), (3900, 0.6, 12), (5600, 0.35, 15), (1200, 0.3, 20)]:
        x += np.sin(2 * np.pi * f * k) * np.exp(-k * q) * a
    x[:int(0.004 * HZ)] += rng.normal(0, 1, int(0.004 * HZ)) * 0.8
    pancada = filt(rng.normal(0, 1, len(k)), 100, 900) * np.exp(-k * 60) * 0.8
    salvar("amb_copo", x * 0.6 + pancada, 0.6)


def ventilador():
    d = 2.2
    k = t(d)
    f = 520 + 140 * np.sin(2 * np.pi * 0.45 * k) ** 2
    fase = 2 * np.pi * np.cumsum(f) / HZ
    x = np.sin(fase) * 0.4 + np.sin(fase * 2.01) * 0.2
    x *= (0.5 + 0.5 * np.sin(2 * np.pi * 14 * k)) * np.sin(np.pi * k / d) ** 2
    x = filt(x + rng.normal(0, 0.05, len(k)), 300, 3000)
    salvar("amb_ventilador", x, 0.35)


def latido():
    x = np.zeros(int(1.3 * HZ))
    for ini in [0.0, 0.42]:
        k = t(0.22)
        f0 = 520 * np.exp(-k * 2.5) + 260
        fase = 2 * np.pi * np.cumsum(f0) / HZ
        v = sum(np.sin(fase * h) / h ** 0.7 for h in range(1, 12))
        v += rng.normal(0, 0.6, len(k))
        v = filt(v, 300, 2400) * env(len(k), 0.01, 0.07)
        i = int(ini * HZ)
        x[i:i + len(k)] += v
    salvar("amb_latido", x, 0.8)


def miado():
    k = t(0.9)
    f0 = 520 + 380 * np.sin(np.pi * np.clip(k / 0.9, 0, 1)) ** 1.5
    fase = 2 * np.pi * np.cumsum(f0) / HZ
    v = sum(np.sin(fase * h) / h for h in range(1, 9))
    # "i-ã-u": formante que abre e fecha
    abre = np.sin(np.pi * np.clip(k / 0.9, 0, 1))
    v = filt(v, 500, 4000) * (0.4 + 0.6 * abre) * env(len(k), 0.06, 0.6)
    salvar("amb_miado", v, 0.6)


def garrafa():
    k = t(1.2)
    x = np.zeros(len(k))
    for f, a in [(1800, 1.0), (2950, 0.5), (4400, 0.3)]:
        x += np.sin(2 * np.pi * f * k) * np.exp(-k * 7) * a
    x *= 0.4
    x += filt(rng.normal(0, 1, len(k)), 1500, 8000) * np.exp(-k * 25) * 0.8  # vidro quicando
    for q in [0.18, 0.31, 0.4]:
        i = int(q * HZ)
        kk = t(0.15)
        x[i:i + len(kk)] += np.sin(2 * np.pi * 2100 * kk) * np.exp(-kk * 30) * 0.4
    salvar("amb_garrafa", x, 0.7)


def gole():
    x = np.zeros(int(0.7 * HZ))
    for ini in [0.05, 0.32]:
        k = t(0.18)
        f = 300 + 500 * k / 0.18
        v = np.sin(2 * np.pi * np.cumsum(f) / HZ) * np.sin(np.pi * k / 0.18) ** 2
        v += filt(rng.normal(0, 1, len(k)), 200, 1200) * 0.2 * np.sin(np.pi * k / 0.18)
        i = int(ini * HZ)
        x[i:i + len(k)] += v
    salvar("amb_gole", x, 0.5)


for g in [chuva, trovao, goteira, grilo, moto, copo, ventilador, latido, miado, garrafa, gole]:
    g()
