#!/usr/bin/env python3
"""Gera as falas dos personagens com vozes neurais grátis do Piper (rhasspy/piper-voices,
pt_BR) a partir do tools/vozes/manifesto.json (feito pelo gerar_falas.gd).

Uso: sintetizar.py PASTA_DOS_MODELOS
  (precisa: pip install piper-tts soundfile scipy numpy; e os .onnx/.onnx.json das vozes
   pt_BR-faber-medium, pt_BR-cadu-medium, pt_BR-jeff-medium, pt_BR-edresson-low)
Só gera o que ainda não existe; apaga os áudios que não estão mais no manifesto.
"""
import json
import os
import re
import sys
import wave
import io

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from piper import PiperVoice, SynthesisConfig

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAIDA_HZ = 22050
# voz, velocidade (length_scale: maior = mais devagar), tom (menor = mais grave)
VOZES = {
    "chico": ("pt_BR-faber-medium", 1.0, 1.0),
    "ze": ("pt_BR-cadu-medium", 0.98, 0.9),
    "raimundo": ("pt_BR-jeff-medium", 0.9, 1.03),
    "tonho": ("pt_BR-edresson-low", 1.12, 0.95),
    "menino": ("pt_BR-jeff-medium", 1.12, 1.38),
    "maria": ("pt_BR-cadu-medium", 1.08, 1.3),
}


def pra_falar(t: str) -> str:
    t = re.sub(r"\b[Kk]{3,}\b", "rá rá rá", t)
    t = re.sub(r"\bZzz+\b", "hum", t)
    t = re.sub(r"\bHehe\b", "rê rê", t)
    t = re.sub(r"\bHmm+\b", "Hum", t)
    t = re.sub(r"\bfour\b", "fór", t, flags=re.I)
    return t


def sintetizar(voz, texto, vel, tom):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        voz.synthesize_wav(pra_falar(texto), w, syn_config=SynthesisConfig(length_scale=vel, noise_scale=0.6, noise_w_scale=0.8))
    buf.seek(0)
    a, hz = sf.read(buf, dtype="float32")
    if a.ndim > 1:
        a = a.mean(axis=1)
    # tom: toca "mais devagar" (mais grave) reamostrando
    if abs(tom - 1.0) > 1e-3:
        cima, baixo = int(round(1000 / tom)), 1000
        a = resample_poly(a, cima, baixo).astype(np.float32)
    if hz != SAIDA_HZ:
        a = resample_poly(a, SAIDA_HZ, hz).astype(np.float32)
    # tira o silêncio das pontas (os pedaços vão ser emendados)
    lim = 0.02 * max(1e-6, float(np.abs(a).max()))
    idx = np.where(np.abs(a) > lim)[0]
    if len(idx):
        pad = int(0.04 * SAIDA_HZ)
        a = a[max(0, idx[0] - pad): idx[-1] + pad]
    pico = float(np.abs(a).max()) or 1.0
    return (a / pico * 0.89).astype(np.float32)


def main():
    modelos = sys.argv[1]
    lista = json.load(open(os.path.join(RAIZ, "tools/vozes/manifesto.json"), encoding="utf-8"))
    vozes = {}
    feitos = 0
    validos = set()
    for i, item in enumerate(lista):
        destino = os.path.join(RAIZ, item["f"])
        validos.add(os.path.abspath(destino))
        if os.path.exists(destino):
            continue
        q = item["q"]
        nome, vel, tom = VOZES[q]
        if nome not in vozes:
            vozes[nome] = PiperVoice.load(os.path.join(modelos, nome + ".onnx"))
        a = sintetizar(vozes[nome], item["t"], vel, tom)
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        sf.write(destino, a, SAIDA_HZ, format="OGG", subtype="VORBIS", compression_level=0.8)
        feitos += 1
        if feitos % 100 == 0:
            print(f"{feitos} gerados ({i + 1}/{len(lista)})", flush=True)
    apagados = 0
    pasta = os.path.join(RAIZ, "assets/voz")
    for d, _, arqs in os.walk(pasta):
        for a in arqs:
            p = os.path.abspath(os.path.join(d, a))
            if a.endswith(".ogg") and p not in validos:
                os.remove(p)
                apagados += 1
            if a.endswith(".ogg.import") and p[:-7] not in validos:
                os.remove(p)  # .import do Godot de um áudio que saiu
    print(f"ok: {feitos} gerados, {apagados} apagados, {len(lista)} no total")


if __name__ == "__main__":
    main()
