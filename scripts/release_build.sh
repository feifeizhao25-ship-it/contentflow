#!/usr/bin/env bash
# 一条命令从当前提交出包（发布流水线 第 1 步）：
#   Android Release APK：android-cn、android-global
#   iOS Release 编译（不签名，证明能编译）：ios-cn、ios-global
# 用法：
#   CF_API_BASE_URL=https://<正式域名>/api/v1 scripts/release_build.sh [all|android|ios]
# 正式签名：CF_ANDROID_KEYSTORE_PATH / CF_ANDROID_KEYSTORE_PASSWORD / CF_ANDROID_KEY_ALIAS /
#   CF_ANDROID_KEY_PASSWORD（或 android/key.properties）。都没有时 Gradle 直接报错，不会悄悄用 debug 签名；
#   只有显式设 ALLOW_DEBUG_RELEASE_SIGNING=true 才用 debug 签名，build-info 里会写明「debug 签名（仅冒烟）」。
# 产物与 build-info.txt 写到 release-out/<提交号>/（已在 .gitignore）。
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
TARGET=${1:-all}

fail() { echo "release_build: $*" >&2; exit 2; }

: "${CF_API_BASE_URL:?需要 CF_API_BASE_URL（https 地址，以 /api/v1 结尾）}"
case "$CF_API_BASE_URL" in https://*/api/v1) ;; *) fail "CF_API_BASE_URL 必须是 https 且以 /api/v1 结尾：$CF_API_BASE_URL" ;; esac
if printf '%s' "$CF_API_BASE_URL" | grep -Eiq '127\.0\.0\.1|localhost|ngrok|10\.0\.2\.2|:18490'; then
  fail "正式包不能指向本机或隧道地址：$CF_API_BASE_URL"
fi

COMMIT=$(git rev-parse --short=12 HEAD)
if [ -n "$(git status --porcelain --untracked-files=no)" ] && [ "${ALLOW_DIRTY:-}" != "true" ]; then
  fail "工作区有未提交的改动；正式包只能从已提交的代码打（提交后再打）"
fi

if [ -f android-cn/android/key.properties ] || [ -n "${CF_ANDROID_KEYSTORE_PATH:-}" ]; then
  SIGNING="正式签名（环境变量或 key.properties）"
elif [ "${ALLOW_DEBUG_RELEASE_SIGNING:-}" = "true" ]; then
  SIGNING="debug 签名（仅冒烟，不能上架）"
else
  SIGNING="缺少正式签名"
fi

OUT="$ROOT/release-out/$COMMIT"
mkdir -p "$OUT"
INFO="$OUT/build-info.txt"
{
  echo "仓库: $(git config --get remote.origin.url 2>/dev/null || echo contentflow)"
  echo "提交: $(git rev-parse HEAD)"
  echo "构建时间: $(date '+%Y-%m-%d %H:%M:%S %z')"
  echo "API_BASE_URL: $CF_API_BASE_URL"
  echo "Flutter: $(flutter --version 2>/dev/null | head -1)"
} > "$INFO"

python3 scripts/verify_android_internet.py
python3 scripts/verify_mobile_release.py

build_android() {
  local edition=$1 version package apk
  version=$(awk '/^version:/{print $2; exit}' "$edition/pubspec.yaml")
  package=$(awk -F'"' '/applicationId *=/{print $2; exit}' "$edition/android/app/build.gradle.kts")
  ( cd "$edition" && flutter pub get && flutter build apk --release --no-pub \
      --dart-define=API_BASE_URL="$CF_API_BASE_URL" \
      --dart-define=APP_VERSION="$version" \
      --dart-define=APP_COMMIT="$COMMIT" )
  apk="$edition/build/app/outputs/flutter-apk/app-release.apk"
  python3 scripts/verify_android_internet.py --apk "$apk"
  cp "$apk" "$OUT/$edition-$version-$COMMIT.apk"
  echo "$edition: 包名 $package 版本 $version 签名 $SIGNING sha256 $(shasum -a 256 "$apk" | cut -d' ' -f1)" >> "$INFO"
}

build_ios() {
  local edition=$1 version
  version=$(awk '/^version:/{print $2; exit}' "$edition/pubspec.yaml")
  ( cd "$edition" && flutter pub get && flutter build ios --release --no-codesign --no-pub \
      --dart-define=API_BASE_URL="$CF_API_BASE_URL" \
      --dart-define=APP_VERSION="$version" \
      --dart-define=APP_COMMIT="$COMMIT" )
  echo "$edition: iOS Release 编译通过（未签名） 版本 $version" >> "$INFO"
}

case "$TARGET" in all|android|ios) ;; *) fail "未知目标：$TARGET（all|android|ios）" ;; esac
if [ "$TARGET" != "ios" ]; then
  build_android android-cn
  build_android android-global
fi
if [ "$TARGET" != "android" ]; then
  [ "$(uname)" = "Darwin" ] || fail "iOS 编译需要 macOS"
  build_ios ios-cn
  build_ios ios-global
fi

echo "完成。构建信息：$INFO"
cat "$INFO"
