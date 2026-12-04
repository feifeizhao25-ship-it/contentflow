#!/usr/bin/env python3
"""Android 正式包门禁（P0-03 / 发布流水线）。

不带参数：检查 android-cn、android-global 的 src/main/AndroidManifest.xml 声明了
android.permission.INTERNET（只在 debug/profile 清单里声明不算，正式包不会带上）。

--apk <path>：检查打好的 APK——合并后的清单必须带 INTERNET，不能是 debuggable，
包里不能夹带证书文件（自签证书不能进正式包）。任何一项不满足都以非 0 退出。
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INTERNET = "android.permission.INTERNET"
CERT_SUFFIXES = (".pem", ".crt", ".cer", ".der", ".p12", ".pfx", ".bks", ".jks", ".keystore")


def check_sources() -> list[str]:
    errors = []
    for market in ("android-cn", "android-global"):
        manifest = ROOT / market / "android/app/src/main/AndroidManifest.xml"
        if not manifest.is_file():
            errors.append(f"{manifest.relative_to(ROOT)}: 缺少文件")
        elif INTERNET not in manifest.read_text(encoding="utf-8"):
            errors.append(f"{manifest.relative_to(ROOT)}: 未声明 {INTERNET}，Release 包将无法联网")
    return errors


def find_aapt() -> str | None:
    if shutil.which("aapt"):
        return shutil.which("aapt")
    for env in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        base = os.environ.get(env)
        if base:
            tools = sorted((Path(base) / "build-tools").glob("*/aapt"))
            if tools:
                return str(tools[-1])
    tools = sorted((Path.home() / "Library/Android/sdk/build-tools").glob("*/aapt"))
    return str(tools[-1]) if tools else None


def check_apk(apk: Path) -> list[str]:
    errors = []
    if not apk.is_file():
        return [f"{apk}: APK 不存在"]
    aapt = find_aapt()
    if not aapt:
        return ["找不到 aapt（Android build-tools），无法检查正式包权限"]
    perms = subprocess.run([aapt, "dump", "permissions", str(apk)], capture_output=True, text=True, check=True).stdout
    if INTERNET not in perms:
        errors.append(f"{apk.name}: 合并后的清单没有 {INTERNET}")
    badging = subprocess.run([aapt, "dump", "badging", str(apk)], capture_output=True, text=True, check=True).stdout
    if "application-debuggable" in badging:
        errors.append(f"{apk.name}: 是 debuggable 包，不能作为正式包")
    with zipfile.ZipFile(apk) as zf:
        certs = [n for n in zf.namelist() if n.lower().endswith(CERT_SUFFIXES) and not n.startswith("META-INF/")]
    if certs:
        errors.append(f"{apk.name}: 包内含证书/密钥文件 {certs[:5]}")
    if not errors:
        package = next((l for l in badging.splitlines() if l.startswith("package:")), "")
        print(f"OK {apk.name}: {INTERNET} 已在合并清单中；非 debuggable；无证书文件；{package}")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", type=Path)
    args = parser.parse_args()
    errors = check_apk(args.apk) if args.apk else check_sources()
    if errors:
        for e in errors:
            print(f"FAIL {e}", file=sys.stderr)
        return 1
    if not args.apk:
        print("OK android-cn / android-global 主清单都声明了 INTERNET")
    return 0


if __name__ == "__main__":
    sys.exit(main())
