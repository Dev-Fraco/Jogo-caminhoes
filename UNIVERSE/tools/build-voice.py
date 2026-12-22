"""Falas do controle de voo com Piper (voz pt_BR-faber-medium, conjunto de dados CC0), com filtro de rádio.

Requer `pip install piper-tts`, o modelo pt_BR-faber-medium.onnx (huggingface.co/rhasspy/piper-voices) e ffmpeg.
Uso: python3 tools/build-voice.py <modelo.onnx>
"""
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

from piper import PiperVoice, SynthesisConfig

OUT = Path(__file__).resolve().parent.parent / 'public/audio'
LINES = {
    'n10': 'Dez.', 'n9': 'Nove.', 'n8': 'Oito.', 'n7': 'Sete.', 'n6': 'Seis.', 'n5': 'Cinco.', 'n4': 'Quatro.', 'n3': 'Três.', 'n2': 'Dois.', 'n1': 'Um.',
    'pronta': 'Controle de Alcântara. Todos os sistemas prontos. Contagem regressiva autorizada.',
    'pronta-kennedy': 'Controle de voo. Todos os sistemas prontos. Contagem regressiva autorizada.',
    'ignicao': 'Ignição.', 'decolagem': 'Decolagem!', 'subida': 'Subida normal. Nariz ao alto.',
    'comandos': 'Os comandos são seus. Boa viagem.', 'cancelada': 'Contagem interrompida.',
}
RADIO = 'silenceremove=start_periods=1:start_threshold=-45dB,highpass=f=320,lowpass=f=3400,acompressor=threshold=-20dB:ratio=5:makeup=3,loudnorm=I=-17'
voice = PiperVoice.load(sys.argv[1])
with tempfile.TemporaryDirectory() as tmp:
    for name, text in LINES.items():
        wav = f'{tmp}/{name}.wav'
        with wave.open(wav, 'wb') as w:
            voice.synthesize_wav(text, w, syn_config=SynthesisConfig(length_scale=1.05))
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', RADIO, '-ar', '24000', '-ac', '1', '-b:a', '48k', str(OUT / f'{name}.mp3')], check=True)
