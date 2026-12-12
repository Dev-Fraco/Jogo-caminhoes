#!/usr/bin/env bash
# Exporta o APK com a ponte de reconhecimento de voz embutida.
# Precisa das variáveis (nada de senha no repositório):
#   GODOT          caminho do executável do Godot 4.3
#   ANDROID_JAR    um android.jar qualquer (API 16+) pra compilar o Java
#   DX_JAR         dx-1.7.jar (com.google.android.tools:dx, Maven Central)
#   BUILD_TOOLS    pasta com zipalign e apksigner
#   GODOT_ANDROID_KEYSTORE_RELEASE_PATH / _USER / _PASSWORD
# Uso: android_voz/exportar.sh saida.apk
set -euo pipefail
cd "$(dirname "$0")/.."
SAIDA="$1"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# 1) Java -> dex (dx antigo só lê classe versão 50, e o código não usa nada do Java 8)
mkdir -p "$TMP/cls"
javac --release 8 -nowarn -cp "$ANDROID_JAR" -d "$TMP/cls" android_voz/src/com/flexonix/voz/*.java
python3 - "$TMP/cls" <<'PY'
import glob, sys
for f in glob.glob(sys.argv[1] + "/**/*.class", recursive=True):
    b = bytearray(open(f, "rb").read()); b[7] = 0x32; open(f, "wb").write(b)
PY
java -cp "$DX_JAR" com.android.dx.command.Main --dex --output="$TMP/voz.dex" "$TMP/cls"

# 2) Godot exporta normal
"$GODOT" --headless --export-release "Android" "$TMP/godot.apk"

# 3) embute o dex + manifesto, alinha e assina de novo
python3 android_voz/patch_apk.py "$TMP/godot.apk" "$TMP/voz.dex" "$TMP/sem_assinatura.apk"
"$BUILD_TOOLS/zipalign" -f -p 4 "$TMP/sem_assinatura.apk" "$TMP/alinhado.apk"
"$BUILD_TOOLS/apksigner" sign --ks "$GODOT_ANDROID_KEYSTORE_RELEASE_PATH" \
  --ks-key-alias "$GODOT_ANDROID_KEYSTORE_RELEASE_USER" \
  --ks-pass env:GODOT_ANDROID_KEYSTORE_RELEASE_PASSWORD \
  --out "$SAIDA" "$TMP/alinhado.apk"
"$BUILD_TOOLS/apksigner" verify "$SAIDA"
echo "APK pronto: $SAIDA"
