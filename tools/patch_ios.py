#!/usr/bin/env python3
"""Run after `npx cap add ios` + `npx cap sync ios` (on a Mac or the CI macOS runner). iPhone-only, portrait, export compliance, an OPAQUE app icon,
launch colour, permission explanations, the .touchquiz file type, and the on-device bridge (Apple Vision text recognition + PDFKit). The Swift code is
appended to AppDelegate.swift so the Xcode project file never needs editing. Only the generated ios/ copy is edited; www/ is untouched."""
import json, plistlib, re, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent; APP = ROOT / "ios/App/App"; BG = (0x1F, 0x4D, 0x3A)
pl_path = APP / "Info.plist"; pl = plistlib.loads(pl_path.read_bytes())
pl["UISupportedInterfaceOrientations"] = ["UIInterfaceOrientationPortrait"]; pl.pop("UISupportedInterfaceOrientations~ipad", None)
pl["UIRequiresFullScreen"] = True; pl["ITSAppUsesNonExemptEncryption"] = False; pl["CFBundleDisplayName"] = "Touch Quiz"
pl["NSCameraUsageDescription"] = "Touch Quiz uses the camera only when you choose to photograph a page you want to study. The photo is read on your iPhone and deleted from the app when you finish."
pl["NSPhotoLibraryUsageDescription"] = "Touch Quiz lets you choose photos or screenshots of study material. They are read on your iPhone and are not uploaded or kept."
pl["UTExportedTypeDeclarations"] = [{"UTTypeIdentifier": "com.mundymorning.touchquiz.project", "UTTypeDescription": "Touch Quiz project", "UTTypeConformsTo": ["public.data"],
    "UTTypeTagSpecification": {"public.filename-extension": ["touchquiz"], "public.mime-type": "application/x-touchquiz"}}]
pl["CFBundleDocumentTypes"] = [{"CFBundleTypeName": "Touch Quiz project", "CFBundleTypeRole": "Viewer", "LSHandlerRank": "Owner", "LSItemContentTypes": ["com.mundymorning.touchquiz.project"]}]
pl["LSSupportsOpeningDocumentsInPlace"] = False
pl_path.write_bytes(plistlib.dumps(pl))

# icon (opaque) and launch colour
src = Image.open(ROOT / "resources/icon-1024.png").convert("RGB"); iconset = APP / "Assets.xcassets/AppIcon.appiconset"
for f in iconset.glob("*"): f.unlink()
src.save(iconset / "AppIcon-1024.png", "PNG")
(iconset / "Contents.json").write_text(json.dumps({"images": [{"filename": "AppIcon-1024.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}], "info": {"author": "xcode", "version": 1}}, indent=2))
splash = APP / "Assets.xcassets/Splash.imageset"
if splash.exists():
    for f in splash.glob("*.png"): Image.new("RGB", (2732, 2732), BG).save(f, "PNG")
for sb in APP.rglob("*.storyboard"):
    t = sb.read_text(); t = t.replace('<color key="backgroundColor" red="1" green="1" blue="1" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>', '<color key="backgroundColor" red="0.122" green="0.302" blue="0.227" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>')
    if 'customClass="CAPBridgeViewController" customModule="Capacitor"' in t: t = t.replace('customClass="CAPBridgeViewController" customModule="Capacitor"', 'customClass="MainViewController" customModule="App" customModuleProvider="target"')
    sb.write_text(t)
for p in iconset.glob("*.png"):
    im = Image.open(p); assert im.mode == "RGB" and im.size == (1024, 1024), f"{p}: {im.mode} {im.size}"

# iPhone only
proj = ROOT / "ios/App/App.xcodeproj/project.pbxproj"
if proj.exists(): proj.write_text(re.sub(r'TARGETED_DEVICE_FAMILY = "?1,2"?;', 'TARGETED_DEVICE_FAMILY = 1;', proj.read_text()))

# native bridge
ad = APP / "AppDelegate.swift"; code = ad.read_text()
if "TouchQuizNativePlugin" not in code:
    for imp in ("import Vision", "import PDFKit"):
        if imp not in code: code = code.replace("import UIKit", f"import UIKit\n{imp}", 1)
    code += "\n\n// ===== Touch Quiz on-device bridge (added by tools/patch_ios.py) =====\n" + (ROOT / "native/ios/TouchQuizNativePlugin.swift").read_text()
    ad.write_text(code)
assert "TouchQuizNativePlugin" in ad.read_text() and 'customClass="MainViewController"' in "".join(s.read_text() for s in APP.rglob("*.storyboard")), "bridge not installed"
print("iOS project patched")
