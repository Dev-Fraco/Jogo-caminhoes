#!/usr/bin/env bash
# Gera o APK do jogo sem Gradle. Uso: ANDROID_SDK=/caminho/do/sdk ./montar.sh [saida.apk]
set -euo pipefail
cd "$(dirname "$0")"; RAIZ=$(cd .. && pwd); BT="$ANDROID_SDK/build-tools/35.0.0"; PL="$ANDROID_SDK/platforms/android-35/android.jar"
SAIDA=$(realpath -m "${1:-VidaRealFC3D.apk}"); CHAVE="${CHAVE:-$RAIZ/../android/app/debug-fixed.jks}"; O=$(mktemp -d); trap 'rm -rf "$O"' EXIT
mkdir -p "$O"/{assets/jogo,classes,dex}; cp -r "$RAIZ"/{index.html,js,assets,vendor} "$O/assets/jogo/"
"$BT/aapt2" compile --dir res -o "$O/res.zip"
"$BT/aapt2" link -I "$PL" --manifest AndroidManifest.xml -A "$O/assets" --min-sdk-version 26 --target-sdk-version 35 --version-code "${VERSAO:-1}" --version-name "0.${VERSAO:-1}" -0 bin -0 webp -0 woff2 -o "$O/base.apk" "$O/res.zip"
javac -nowarn --release 11 -cp "$PL" -d "$O/classes" $(find src -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$PL" --output "$O/dex" $(find "$O/classes" -name '*.class')
(cd "$O/dex" && zip -q "$O/base.apk" classes.dex); "$BT/zipalign" -f 4 "$O/base.apk" "$O/alinhado.apk"
"$BT/apksigner" sign --ks "$CHAVE" --ks-pass "pass:${SENHA:-android}" --out "$SAIDA" "$O/alinhado.apk"; rm -f "$SAIDA.idsig"; ls -la "$SAIDA"
