#!/bin/bash
# Uso: BT=<build-tools> JAR=<android.jar> KS=<keystore> KSPASS=<senha> OUT=<saida.apk> ./build.sh
set -euo pipefail; cd "$(dirname "$0")"; T=$(mktemp -d); mkdir "$T/c"
"$BT/aapt2" compile --dir res -o "$T/r.zip"
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml -A assets -o "$T/a.apk" "$T/r.zip"
javac -source 8 -target 8 -bootclasspath "$JAR" -d "$T/c" src/com/flexonix/bingo/*.java
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$T" "$T"/c/com/flexonix/bingo/*.class
(cd "$T" && zip -q a.apk classes.dex)
"$BT/zipalign" -f 4 "$T/a.apk" "$T/b.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass env:KSPASS --out "$OUT" "$T/b.apk"
"$BT/apksigner" verify -v "$OUT"; rm -r "$T"
