#!/usr/bin/env python3
"""Builds the Android app: generates android/ if needed, syncs www/, patches, and runs Gradle.
   python3 tools/build_android.py            -> debug APK  (android/app/build/outputs/apk/debug/app-debug.apk)
   python3 tools/build_android.py release    -> release APK + AAB (signed when TQ_KEYSTORE* are set)
Needs: Node 20+, JDK 17+, the Android SDK (ANDROID_HOME) and Python with Pillow."""
import os, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; os.chdir(ROOT)
def run(*a): print("+", " ".join(a)); subprocess.check_call(a)
mode = sys.argv[1] if len(sys.argv) > 1 else "debug"
if not (ROOT / "node_modules").exists(): run("npm", "install")
if not (ROOT / "android").exists(): run("npx", "cap", "add", "android")
run("npx", "cap", "sync", "android"); run(sys.executable, "tools/patch_android.py")
sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
if sdk: (ROOT / "android/local.properties").write_text(f"sdk.dir={sdk}\n")
g = "./gradlew"; os.chdir(ROOT / "android")
if mode == "release": run(g, "assembleRelease", "bundleRelease", "--no-daemon")
else: run(g, "assembleDebug", "--no-daemon")
