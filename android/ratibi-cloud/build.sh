#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?Set ANDROID_JAR}"
: "${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS}"
: "${MONEY_KEYSTORE:?Set MONEY_KEYSTORE}"
: "${MONEY_STORE_PASS_FILE:?Set MONEY_STORE_PASS_FILE}"
out="${MONEY_OUTPUT:-$PWD/build}"
mkdir -p "$out"/{classes,dex}
bt="$ANDROID_BUILD_TOOLS"
"$bt/aapt2" compile --dir res -o "$out/res.zip"
"$bt/aapt2" link -A assets -I "$ANDROID_JAR" --manifest AndroidManifest.xml -o "$out/unsigned.apk" "$out/res.zip"
if command -v javac >/dev/null; then javac --release 8 -encoding UTF-8 -cp "$ANDROID_JAR" -d "$out/classes" $(find src -name '*.java'); else java -jar "${ECJ_JAR:?Set ECJ_JAR when javac is unavailable}" -8 -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$out/classes" $(find src -name '*.java'); fi
"$bt/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$out/dex" $(find "$out/classes" -name '*.class')
(cd "$out/dex" && zip -qj "$out/unsigned.apk" classes.dex)
"$bt/zipalign" -f -p 4 "$out/unsigned.apk" "$out/aligned.apk"
"$bt/apksigner" sign --ks "$MONEY_KEYSTORE" --ks-key-alias money --ks-pass "file:$MONEY_STORE_PASS_FILE" --out "$out/Ratibi.apk" "$out/aligned.apk"
"$bt/apksigner" verify --verbose "$out/Ratibi.apk"
