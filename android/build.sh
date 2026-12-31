#!/usr/bin/env sh
# LanDrop Android APK —— Gradle-less 构建脚本
#
# 用法:
#   sh android/build.sh [输出APK路径]
#
# 依赖:
#   Android SDK: build-tools 34.0.0（aapt2/d8.jar/apksigner.jar/zipalign）与 platforms/android-34/android.jar
#   JDK 17（javac/java/jar/keytool）
#   chpp: 优先 CHPP 环境变量，其次 ../../chronos/chpp(.exe)，再次 tools/chpp
#
# 产物默认: dist/landrop-<version>-android-arm64.apk
# 原生引擎由 Chronospp AOT 交叉编译（GOOS=android GOARCH=arm64），打包为 lib/arm64-v8a/liblandrop.so；
# Activity 启动它，等待本机健康检查通过后加载同一份 LanDrop UI。
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"

to_unix() {
    if command -v cygpath >/dev/null 2>&1; then
        cygpath -u "$1" 2>/dev/null || printf '%s' "$1"
    else
        printf '%s' "$1"
    fi
}
winpath() {
    if command -v cygpath >/dev/null 2>&1; then
        cygpath -w "$1"
    else
        printf '%s' "$1"
    fi
}

SDK="$(to_unix "${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}")"
if [ -z "${BT:-}" ]; then
    if [ -d "$SDK/build-tools/34.0.0" ]; then
        BT="$SDK/build-tools/34.0.0"
    else
        BT="$(ls -d "$SDK"/build-tools/* 2>/dev/null | sort -V | tail -1 || true)"
    fi
fi
if [ -z "${PLAT:-}" ]; then
    if [ -f "$SDK/platforms/android-34/android.jar" ]; then
        PLAT="$SDK/platforms/android-34/android.jar"
    else
        PLAT="$(ls "$SDK"/platforms/android-*/android.jar 2>/dev/null | sort -V | tail -1 || true)"
    fi
fi
if [ -z "$BT" ] || [ ! -d "$BT" ]; then
    echo "错误：找不到 Android build-tools（SDK=$SDK）" >&2
    exit 1
fi
if [ -z "$PLAT" ] || [ ! -f "$PLAT" ]; then
    echo "错误：找不到 android.jar（SDK=$SDK）" >&2
    exit 1
fi

JAVA_BIN=""
if [ -n "${JAVA_HOME:-}" ]; then
    JH="$(to_unix "$JAVA_HOME")"
    if [ -x "$JH/bin/java" ] || [ -x "$JH/bin/java.exe" ]; then
        JAVA_BIN="$JH/bin"
    fi
fi
if [ -z "$JAVA_BIN" ] && command -v java >/dev/null 2>&1; then
    JAVA_BIN="$(dirname "$(command -v java)")"
fi
if [ -z "$JAVA_BIN" ]; then
    echo "错误：找不到 JDK（需要 javac/java/jar/keytool；请设置 JAVA_HOME）" >&2
    exit 1
fi
JAVA="$JAVA_BIN/java"
JAVAC="$JAVA_BIN/javac"
JAR="$JAVA_BIN/jar"
KEYTOOL="$JAVA_BIN/keytool"
[ -x "$JAVA" ] || JAVA="$JAVA_BIN/java.exe"
[ -x "$JAVAC" ] || JAVAC="$JAVA_BIN/javac.exe"
[ -x "$JAR" ] || JAR="$JAVA_BIN/jar.exe"
[ -x "$KEYTOOL" ] || KEYTOOL="$JAVA_BIN/keytool.exe"

find_tool() {
    name="$1"
    if [ -x "$BT/$name" ]; then printf '%s' "$BT/$name"
    elif [ -x "$BT/$name.exe" ]; then printf '%s' "$BT/$name.exe"
    else return 1; fi
}
AAPT2="$(find_tool aapt2 || true)"
ZIPALIGN="$(find_tool zipalign || true)"
D8JAR="$BT/lib/d8.jar"
APKSIGNERJAR="$BT/lib/apksigner.jar"
if [ -z "$AAPT2" ] || [ -z "$ZIPALIGN" ] || [ ! -f "$D8JAR" ] || [ ! -f "$APKSIGNERJAR" ]; then
    echo "错误：build-tools 缺少 aapt2/zipalign/d8.jar/apksigner.jar（BT=$BT）" >&2
    exit 1
fi

CHPP_PATH=""
for cand in "${CHPP:-}" "$ROOT/../../chronos/chpp.exe" "$ROOT/../../chronos/chpp" "$ROOT/tools/chpp.exe" "$ROOT/tools/chpp"; do
    if [ -n "$cand" ] && [ -x "$cand" ]; then
        CHPP_PATH="$cand"
        break
    fi
done
if [ -z "$CHPP_PATH" ]; then
    echo "错误：找不到 chpp（可用 CHPP=/path/to/chpp 指定）" >&2
    exit 1
fi

VERSION="$(grep -m1 -oE 'const APP_VERSION = "[^"]+"' "$ROOT/landrop.chpp" | sed -E 's/.*"([^"]+)"/\1/')"
if [ -z "$VERSION" ]; then
    echo "错误：无法从 landrop.chpp 读取 APP_VERSION" >&2
    exit 1
fi
VERSION_CODE="$(printf '%s' "$VERSION" | awk -F. '{printf "%d", ($1+0)*10000 + ($2+0)*100 + ($3+0)}')"
OUT="${1:-$ROOT/dist/landrop-$VERSION-android-arm64.apk}"

BUILD="$HERE/.build"
rm -rf "$BUILD"
mkdir -p "$BUILD/classes" "$BUILD/dex" "$BUILD/gen" "$BUILD/assets" "$BUILD/lib/arm64-v8a" "$BUILD/tmp"

echo "==> 1/6 复制 UI 资源"
if [ ! -f "$ROOT/ui/index.html" ] || [ ! -f "$ROOT/ui/qrcode.js" ]; then
    echo "错误：ui/index.html 或 ui/qrcode.js 缺失" >&2
    exit 1
fi
cp -r "$ROOT/ui" "$BUILD/assets/ui"

echo "==> 2/6 AOT 交叉编译 Android arm64 引擎"
(
    cd "$ROOT"
    "$CHPP_PATH" aot landrop.chpp --target android arm64 \
        -o "$BUILD/lib/arm64-v8a/liblandrop.so"
)

echo "==> 3/6 编译 Android 资源与 Manifest"
MANIFEST="$BUILD/AndroidManifest.xml"
sed -e "s/android:versionCode=\"[^\"]*\"/android:versionCode=\"$VERSION_CODE\"/" \
    -e "s/android:versionName=\"[^\"]*\"/android:versionName=\"$VERSION\"/" \
    "$HERE/app/src/main/AndroidManifest.xml" > "$MANIFEST"
"$AAPT2" compile --dir "$(winpath "$HERE/app/src/main/res")" -o "$(winpath "$BUILD/res.zip")"
"$AAPT2" link -o "$(winpath "$BUILD/base.apk")" -I "$(winpath "$PLAT")" \
    --manifest "$(winpath "$MANIFEST")" --java "$(winpath "$BUILD/gen")" \
    --min-sdk-version 26 --target-sdk-version 34 \
    --version-code "$VERSION_CODE" --version-name "$VERSION" \
    "$(winpath "$BUILD/res.zip")"

echo "==> 4/6 编译 Java 并转 dex"
JAVA_FILES=""
for f in $(find "$HERE/app/src/main/java" -name '*.java' | sort); do
    JAVA_FILES="$JAVA_FILES $(winpath "$f")"
done
for f in "$BUILD/gen/com/landrop/app/R.java"; do
    if [ -f "$f" ]; then
        JAVA_FILES="$JAVA_FILES $(winpath "$f")"
    fi
done
# shellcheck disable=SC2086
"$JAVAC" -encoding UTF-8 -nowarn -source 8 -target 8 -Xlint:-options \
    -bootclasspath "$(winpath "$PLAT")" -classpath "$(winpath "$PLAT")" \
    -d "$(winpath "$BUILD/classes")" $JAVA_FILES
"$JAR" cf "$(winpath "$BUILD/classes.jar")" -C "$(winpath "$BUILD/classes")" .
"$JAVA" -cp "$(winpath "$D8JAR")" com.android.tools.r8.D8 \
    --lib "$(winpath "$PLAT")" --min-api 26 --output "$(winpath "$BUILD/dex")" \
    "$(winpath "$BUILD/classes.jar")"

echo "==> 5/6 组装 APK"
"$JAR" uf "$(winpath "$BUILD/base.apk")" -C "$(winpath "$BUILD/dex")" classes.dex
# 资源用 jar 加入，避免 Windows 上 aapt2 -A 把反斜杠写进 APK 条目名。
"$JAR" uf "$(winpath "$BUILD/base.apk")" -C "$(winpath "$BUILD")" assets
# 原生库以未压缩方式加入（extractNativeLibs=true 也可解压；保留原始可执行位）
"$JAR" uf0 "$(winpath "$BUILD/base.apk")" -C "$(winpath "$BUILD")" lib/arm64-v8a/liblandrop.so
"$ZIPALIGN" -f -p 4 "$(winpath "$BUILD/base.apk")" "$(winpath "$BUILD/aligned.apk")"

echo "==> 6/6 签名"
KS="$HERE/landrop.keystore"
if [ ! -f "$KS" ]; then
    "$KEYTOOL" -genkeypair -keystore "$(winpath "$KS")" -alias landrop \
        -keyalg RSA -keysize 2048 -storetype PKCS12 -validity 10000 \
        -storepass android -keypass android \
        -dname "CN=LanDrop, OU=Dev, O=Chronospp, L=CN, ST=CN, C=CN" >/dev/null 2>&1
fi
mkdir -p "$(dirname "$OUT")"
"$JAVA" -jar "$(winpath "$APKSIGNERJAR")" sign --ks "$(winpath "$KS")" \
    --ks-pass pass:android --key-pass pass:android \
    --out "$(winpath "$OUT")" "$(winpath "$BUILD/aligned.apk")"

echo ""
echo "✓ 构建完成: $OUT"
ls -lh "$OUT"
