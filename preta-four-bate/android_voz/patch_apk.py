#!/usr/bin/env python3
"""Coloca a ponte de voz (classes2.dex) dentro do APK exportado pelo Godot e
acrescenta no AndroidManifest binário o que o reconhecimento e a leitura de voz
precisam a partir do Android 11:
    <queries>
      <intent><action android:name="android.speech.RecognitionService"/></intent>
      <intent><action android:name="android.intent.action.TTS_SERVICE"/></intent>
    </queries>
e a permissão RECORD_AUDIO, se ainda não estiver lá.

Uso: patch_apk.py entrada.apk classes2.dex saida_nao_assinado.apk
Depois: zipalign + apksigner (veja exportar.sh).
"""
import struct
import sys
import zipfile

NS_ANDROID = "http://schemas.android.com/apk/res/android"
ATTR_NAME_ID = 0x01010003
QUERIES = ["android.speech.RecognitionService", "android.intent.action.TTS_SERVICE"]
PERMISSAO = "android.permission.RECORD_AUDIO"


def ler_pool(b, off):
    typ, hsz, size = struct.unpack_from("<HHI", b, off)
    assert typ == 1
    n, nst, flags, sstart, ststart = struct.unpack_from("<IIIII", b, off + 8)
    assert nst == 0, "pool com estilos não suportado"
    utf8 = bool(flags & 0x100)
    offs = struct.unpack_from("<%dI" % n, b, off + hsz)
    out = []
    for o in offs:
        p = off + sstart + o
        if utf8:
            l = b[p]; p += 1
            if l & 0x80:
                p += 1
            l = b[p]; p += 1
            if l & 0x80:
                l = ((l & 0x7F) << 8) | b[p]; p += 1
            out.append(b[p:p + l].decode("utf-8"))
        else:
            l = struct.unpack_from("<H", b, p)[0]; p += 2
            if l & 0x8000:
                l = ((l & 0x7FFF) << 16) | struct.unpack_from("<H", b, p)[0]; p += 2
            out.append(b[p:p + l * 2].decode("utf-16-le"))
    return out, flags, size


def montar_pool(strs, flags):
    utf8 = bool(flags & 0x100)
    dados = bytearray()
    offs = []
    for s in strs:
        offs.append(len(dados))
        if utf8:
            e = s.encode("utf-8")
            for l in (len(s), len(e)):
                if l > 0x7F:
                    dados += bytes([(l >> 8) | 0x80, l & 0xFF])
                else:
                    dados.append(l)
            dados += e + b"\0"
        else:
            e = s.encode("utf-16-le")
            l = len(e) // 2
            if l > 0x7FFF:
                dados += struct.pack("<HH", (l >> 16) | 0x8000, l & 0xFFFF)
            else:
                dados += struct.pack("<H", l)
            dados += e + b"\0\0"
    while len(dados) % 4:
        dados.append(0)
    hsz = 28
    sstart = hsz + 4 * len(strs)
    size = sstart + len(dados)
    cab = struct.pack("<HHIIIIII", 1, hsz, size, len(strs), 0, flags & ~0x1, sstart, 0)
    return cab + struct.pack("<%dI" % len(strs), *offs) + bytes(dados)


def patch_manifest(b):
    b = bytes(b)
    assert struct.unpack_from("<HH", b, 0) == (3, 8)
    strs, flags, pool_size = ler_pool(b, 8)
    resto = b[8 + pool_size:]
    # mapa de recursos (ids dos atributos) logo depois do pool
    typ, hsz, size = struct.unpack_from("<HHI", resto, 0)
    assert typ == 0x0180
    ids = list(struct.unpack_from("<%dI" % ((size - 8) // 4), resto, 8))
    nome_attr = ids.index(ATTR_NAME_ID)
    ns = strs.index(NS_ANDROID)

    def idx(s):
        if s not in strs:
            strs.append(s)
        return strs.index(s)

    def ini(nome, valor=None):
        attrs = b""
        if valor is not None:
            v = idx(valor)
            attrs = struct.pack("<IIIHBBI", ns, nome_attr, v, 8, 0, 3, v)
        n = 1 if valor is not None else 0
        corpo = struct.pack("<IIIIHHHHHH", 0, 0xFFFFFFFF, 0xFFFFFFFF, idx(nome), 20, 20, n, 0, 0, 0) + attrs
        return struct.pack("<HHI", 0x0102, 16, 8 + len(corpo)) + corpo

    def fim(nome):
        return struct.pack("<HHIIIII", 0x0103, 16, 24, 0, 0xFFFFFFFF, 0xFFFFFFFF, idx(nome))

    # já tem? (não aplica duas vezes)
    if QUERIES[0] in strs:
        return None
    novo = b""
    if PERMISSAO not in strs:
        novo += ini("uses-permission", PERMISSAO) + fim("uses-permission")
    novo += ini("queries")
    for q in QUERIES:
        novo += ini("intent") + ini("action", q) + fim("action") + fim("intent")
    novo += fim("queries")

    # acha o fim do <manifest>
    i_manifest = strs.index("manifest")
    p = size  # depois do mapa de recursos
    pos_fim = None
    while p < len(resto):
        t, h, s = struct.unpack_from("<HHI", resto, p)
        if t == 0x0103 and struct.unpack_from("<I", resto, p + 20)[0] == i_manifest:
            pos_fim = p
        p += s
    assert pos_fim is not None
    nos = resto[:pos_fim] + novo + resto[pos_fim:]
    pool = montar_pool(strs, flags)
    corpo = pool + nos
    return struct.pack("<HHI", 3, 8, 8 + len(corpo)) + corpo


def main():
    ent, dex, sai = sys.argv[1:4]
    zin = zipfile.ZipFile(ent)
    zout = zipfile.ZipFile(sai, "w")
    nomes = zin.namelist()
    n_dex = 1
    while "classes%d.dex" % (n_dex + 1) in nomes:
        n_dex += 1
    for info in zin.infolist():
        if info.filename.startswith("META-INF/"):
            continue  # assinatura antiga sai; o apksigner assina de novo
        dados = zin.read(info.filename)
        if info.filename == "AndroidManifest.xml":
            novo = patch_manifest(dados)
            if novo is not None:
                dados = novo
        zi = zipfile.ZipInfo(info.filename, info.date_time)
        zi.compress_type = info.compress_type
        zi.external_attr = info.external_attr
        zout.writestr(zi, dados)
    zi = zipfile.ZipInfo("classes%d.dex" % (n_dex + 1), (2024, 1, 1, 0, 0, 0))
    zi.compress_type = zipfile.ZIP_DEFLATED
    zout.writestr(zi, open(dex, "rb").read())
    zout.close()
    print("ok: classes%d.dex" % (n_dex + 1))


if __name__ == "__main__":
    main()
