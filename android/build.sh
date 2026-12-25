#!/bin/bash
# Builds and signs the APK. Needs (all in Ubuntu apt): openjdk, aapt, dalvik-exchange, zipalign, apksigner, android-sdk-platform-23.
set -e
cd "$(dirname "$0")"
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
V=$(sed -n 's/.*versionName="\([^"]*\)".*/\1/p' AndroidManifest.xml)
rm -rf build; mkdir -p build/stubs build/classes build/assets; cp -r ../www build/assets/www
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath $JAR -d build/stubs stubs/android/webkit/*.java
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath $JAR -cp build/stubs -d build/classes src/com/safemine/ai/*.java
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
aapt package -f -M AndroidManifest.xml -S res -A build/assets -I $JAR -0 arsc -F build/u.apk
(cd build && aapt add u.apk classes.dex >/dev/null)
zipalign -f -p 4 build/u.apk build/a.apk
[ -f release.jks ] || { echo "release.jks is missing. Updates must be signed with the original key."; exit 1; }
apksigner sign --ks release.jks --ks-pass file:keystore-password.txt --min-sdk-version 24 --out ../SafeMine-AI-$V.apk build/a.apk
apksigner verify --min-sdk-version 24 -v ../SafeMine-AI-$V.apk | head -6
