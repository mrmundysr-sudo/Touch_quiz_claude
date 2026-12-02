#!/usr/bin/env python3
"""Run after `npx cap add android` + `npx cap sync android`. Installs the on-device bridge (ML Kit text recognition, PDF page drawing, opened-file reading),
registers the .touchquiz file type, sets the icon, splash and name, turns system backup off (study material never leaves the phone), and adds optional
release signing from environment variables (TQ_KEYSTORE, TQ_KEYSTORE_PASSWORD, TQ_KEY_ALIAS, TQ_KEY_PASSWORD). Only the generated android/ copy is edited."""
import os, re, shutil
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / "android"; MAIN = A / "app/src/main"; RES = MAIN / "res"; PKG = MAIN / "java/com/mundymorning/touchquiz"
GREEN = (31, 77, 58)

# 1. native bridge
shutil.copy(ROOT / "native/android/TouchQuizNativePlugin.java", PKG / "TouchQuizNativePlugin.java")
shutil.copy(ROOT / "native/android/MainActivity.java", PKG / "MainActivity.java")

# 2. manifest: no system backup, project files open in the app
mf = MAIN / "AndroidManifest.xml"; s = mf.read_text()
s = s.replace('android:allowBackup="true"', 'android:allowBackup="false" android:dataExtractionRules="@xml/data_extraction_rules" android:fullBackupContent="false"')
filters = '''
            <!-- .touchquiz project files opened from Messages, Mail, Files or any other app -->
            <intent-filter android:autoVerify="false">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="content" />
                <data android:scheme="file" />
                <data android:mimeType="application/x-touchquiz" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="content" />
                <data android:scheme="file" />
                <data android:mimeType="*/*" />
                <data android:host="*" />
                <data android:pathPattern=".*\\\\.touchquiz" />
                <data android:pathPattern=".*\\\\..*\\\\.touchquiz" />
            </intent-filter>
'''
if "touchquiz" not in s.split("<provider")[0].split("LAUNCHER")[1]:
    s = s.replace("</intent-filter>\n\n        </activity>", "</intent-filter>\n" + filters + "\n        </activity>", 1)
if "permission.CAMERA" not in s:
    s = s.replace('<uses-permission android:name="android.permission.INTERNET" />', '<uses-permission android:name="android.permission.INTERNET" />\n    <!-- only when the person chooses "Take a photo"; explained in the app first -->\n    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />')
mf.write_text(s)
(RES / "xml/data_extraction_rules.xml").write_text('<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules>\n    <cloud-backup disableIfNoEncryptionCapabilities="false"><exclude domain="root"/><exclude domain="file"/><exclude domain="database"/><exclude domain="sharedpref"/><exclude domain="external"/></cloud-backup>\n    <device-transfer><exclude domain="root"/><exclude domain="file"/><exclude domain="database"/><exclude domain="sharedpref"/><exclude domain="external"/></device-transfer>\n</data-extraction-rules>\n')

# 3. gradle: ML Kit (bundled model: works offline), version, optional signing
g = A / "app/build.gradle"; s = g.read_text()
if "mlkit" not in s:
    s = s.replace("    implementation project(':capacitor-cordova-android-plugins')", "    implementation project(':capacitor-cordova-android-plugins')\n    implementation 'com.google.mlkit:text-recognition:16.0.1'")
s = re.sub(r"versionCode \d+", f"versionCode {os.environ.get('TQ_VERSION_CODE', '1')}", s)
s = re.sub(r'versionName "[^"]*"', f'versionName "{os.environ.get("TQ_VERSION_NAME", "1.0.0")}"', s)
if "TQ_KEYSTORE" not in s:
    s = s.replace("    buildTypes {", '''    signingConfigs {
        release {
            if (System.getenv("TQ_KEYSTORE")) {
                storeFile file(System.getenv("TQ_KEYSTORE")); storePassword System.getenv("TQ_KEYSTORE_PASSWORD")
                keyAlias System.getenv("TQ_KEY_ALIAS"); keyPassword System.getenv("TQ_KEY_PASSWORD")
            }
        }
    }
    buildTypes {''', 1)
    s = s.replace("        release {\n            minifyEnabled false", "        release {\n            if (System.getenv(\"TQ_KEYSTORE\")) { signingConfig signingConfigs.release }\n            minifyEnabled false", 1)
g.write_text(s)

# 4. name, colours, icon, splash
(RES / "values/ic_launcher_background.xml").write_text('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1F4D3A</color>\n</resources>\n')
icon = Image.open(ROOT / "resources/icon-1024.png").convert("RGB"); fg = Image.open(ROOT / "resources/android-foreground-432.png").convert("RGBA")
dens = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for d, k in dens.items():
    out = RES / f"mipmap-{d}"; out.mkdir(exist_ok=True)
    sq = icon.resize((int(48 * k), int(48 * k)), Image.LANCZOS); sq.save(out / "ic_launcher.png")
    r = Image.new("RGBA", sq.size, (0, 0, 0, 0)); m = Image.new("L", sq.size, 0)
    from PIL import ImageDraw; ImageDraw.Draw(m).ellipse((0, 0, sq.size[0] - 1, sq.size[1] - 1), fill=255); r.paste(sq, (0, 0), m); r.save(out / "ic_launcher_round.png")
    fg.resize((int(108 * k), int(108 * k)), Image.LANCZOS).save(out / "ic_launcher_foreground.png")
for p in RES.glob("drawable*/splash.png"):
    w, h = Image.open(p).size; im = Image.new("RGB", (w, h), GREEN); ic = icon.resize((min(w, h) // 3,) * 2, Image.LANCZOS); im.paste(ic, ((w - ic.size[0]) // 2, (h - ic.size[1]) // 2)); im.save(p)
print("Android project patched")
