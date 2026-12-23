#!/usr/bin/env bash
set -euo pipefail
: "${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS}"
apk="$1"
expected="01b5be1375b59b49e20cee926d1308d94adc9021d28742c9628d9e1076aee894"
actual=$("$ANDROID_BUILD_TOOLS/apksigner" verify --print-certs "$apk" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')
test "$actual" = "$expected"
"$ANDROID_BUILD_TOOLS/aapt2" dump badging "$apk" | head -1 | grep -F "name='com.baselghanem.ratibi.cloud'"
sha256sum "$apk"
