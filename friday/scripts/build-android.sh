#!/usr/bin/env bash
# Linux/CI port of scripts/build-android.ps1. Builds a PRIVATE test APK.
# Uses android/local-debug.keystore if present; otherwise ANDROID_KEYSTORE_BASE64
# (a CI secret) or, last, a throwaway key. A throwaway key cannot upgrade an APK
# signed with the original Windows key: uninstall the old app first.
set -euo pipefail
cd "$(dirname "$0")/.."
SDK="${ANDROID_HOME:?set ANDROID_HOME}"; BT="$SDK/build-tools/35.0.0"; JAR="$SDK/platforms/android-35/android.jar"
for f in "$JAR" "$BT/aapt2" "$BT/d8" "$BT/zipalign" "$BT/apksigner"; do [ -e "$f" ] || { echo "Missing $f" >&2; exit 1; }; done
VERSION=$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' android/app/src/main/AndroidManifest.xml)
npx vite build --config vite.mobile.config.ts
ASSETS=android/app/src/main/assets
# FRIDAY's 3D anime character (VRM). Its licence allows redistribution, so it is always bundled. See characters/vrm/LICENSE.md.
mkdir -p "$ASSETS/characters/vrm"; cp characters/vrm/friday.vrm "$ASSETS/characters/vrm/friday.vrm"
# Haris AI from the owner's artwork: one rigged 3D model per outfit (see characters/haris/README.md).
mkdir -p "$ASSETS/characters/haris"; cp characters/haris/*.glb "$ASSETS/characters/haris/"
if [ -d assets/characters/evelyn ]; then mkdir -p "$ASSETS/characters"; cp -r assets/characters/evelyn "$ASSETS/characters/"; else echo "NOTE: Evelyn (PMX) is not in source (its licence forbids redistribution); the APK uses the bundled VRM character." >&2; fi
node --import tsx scripts/export-mobile-personality.ts
# Per-phone activation: the owner's PUBLIC key goes into the APK (the private key never does).
PUB=android/activation-public-key.txt
if [ ! -s "$PUB" ]; then echo "Missing $PUB. The owner must run 'node scripts/friday-activation.mjs init' once and commit that file (it is the public key, safe to commit)." >&2; exit 1; fi
cp "$PUB" "$ASSETS/activation_public_key.txt"
# On-device voice models (Silero VAD, MIT; GE2E speaker encoder from Resemblyzer, Apache-2.0). See android/models/README.md.
for m in silero_vad_16k.safetensors voice_encoder.safetensors; do [ -s "android/models/$m" ] || { echo "Missing android/models/$m" >&2; exit 1; }; cp "android/models/$m" "$ASSETS/$m"; done
# sherpa-onnx engines (TitaNet voiceprint, wake phrase keyword spotting) with their native library, checked
# against pinned hashes. FRIDAY falls back to the models above on phones where they cannot run. See SherpaVoice.java.
SHERPA=android/app/build/sherpa; rm -rf "$SHERPA" "$ASSETS/sherpa"
./scripts/fetch-sherpa.sh android "$SHERPA"
cp -r "$SHERPA/assets/sherpa" "$ASSETS/sherpa"
# MediaPipe gesture recogniser for hand shapes in gesture mode (library + model checked against pinned hashes).
# Its Java code (android/app/src/mediapipe) is built only here; without it FRIDAY uses motion gestures only.
MP=android/app/build/mediapipe; rm -rf "$MP" "$ASSETS/mediapipe"
./scripts/fetch-mediapipe.sh "$MP"
cp -r "$MP/assets/mediapipe" "$ASSETS/mediapipe"
MPCP=$(find "$MP/jars" -name '*.jar' | sort | tr '\n' ':')
OUT=android/app/build/ci; rm -rf "$OUT"; mkdir -p "$OUT/classes" "$OUT/dex" "$OUT/res/drawable"
javac -encoding UTF-8 -source 8 -target 8 -classpath "$JAR:$MPCP" -d "$OUT/classes" $(find android/app/src/main/java android/app/src/mediapipe/java -name '*.java')
(cd "$OUT/classes" && jar --create --file ../classes.jar .)
"$BT/d8" --lib "$JAR" --min-api 26 --output "$OUT/dex" "$OUT/classes.jar" $(find "$MP/jars" -name '*.jar' | sort)
ICON=branding/friday-icon.png; [ -f "$ICON" ] || ICON=build/icon.png
cp "$ICON" "$OUT/res/drawable/myraa_icon.png"; cp -r android/app/src/main/res/* "$OUT/res/"
"$BT/aapt2" compile --dir "$OUT/res" -o "$OUT/resources.zip"
"$BT/aapt2" link --manifest android/app/src/main/AndroidManifest.xml -I "$JAR" -A "$ASSETS" -0 task --min-sdk-version 26 --target-sdk-version 35 -o "$OUT/unsigned.apk" "$OUT/resources.zip"
(cd "$OUT/dex" && zip -q ../unsigned.apk classes*.dex)
(cd "$SHERPA" && zip -q -r "$OLDPWD/$OUT/unsigned.apk" lib)
(cd "$MP" && zip -q -r "$OLDPWD/$OUT/unsigned.apk" lib)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
KS=android/local-debug.keystore
if [ ! -f "$KS" ]; then
  if [ -n "${ANDROID_KEYSTORE_BASE64:-}" ]; then echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$KS"
  else keytool -genkeypair -keystore "$KS" -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=FRIDAY CI Throwaway,O=FRIDAY,C=IN'; fi
fi
mkdir -p artifacts/android; APK="artifacts/android/FRIDAY-Mobile-$VERSION-private.apk"
"$BT/apksigner" sign --ks "$KS" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out "$APK" "$OUT/aligned.apk"
"$BT/apksigner" verify --print-certs "$APK"
"$BT/aapt2" dump badging "$APK" | head -3
sha256sum "$APK"; echo "PRIVATE Android candidate: $APK"
