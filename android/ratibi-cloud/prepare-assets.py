"""Prepare APK assets from the current Money/salary canonical web checkout."""
from pathlib import Path
import re, shutil, sys, xml.etree.ElementTree as ET
root = Path(__file__).resolve().parent
salary = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root.parents[1] / "salary"
version = ET.parse(root / "AndroidManifest.xml").getroot().get("{http://schemas.android.com/apk/res/android}versionName")
target = root / "assets" / "ratibi"
target.mkdir(parents=True, exist_ok=True)
ignore = {"tests","manifest.webmanifest","sw.js","install.js","refresh.html"}
for path in salary.iterdir():
    if path.name in ignore or path.suffix == ".md":
        continue
    out = target / path.name
    if path.is_dir():
        shutil.copytree(path, out, dirs_exist_ok=True)
    else:
        shutil.copy2(path, out)
index = (salary / "index.html").read_text()
index,n = re.subn(r'<script>\s*\(\(\) => \{\s*const ua = navigator.userAgent.*?</script>', '', index, count=1, flags=re.S)
assert n == 1 and "mobile-app.html" not in index, "Review mobile redirect before bundling."
index = re.sub(r'<link rel="manifest"[^>]*>', '', index)
index = re.sub(r'<script defer src="install\.js[^"]*"></script>', '', index)
card=f'<article class="panel installCard"><img src="icons/app-192.png" width="64" height="64" alt=""><div class="installCopy"><span class="eyebrow">راتبي للاندرويد</span><h2>تحديث التطبيق</h2><p>الاصدار {version} · تخزين سحابي فقط</p></div><a id="installAppBtn" data-native-update="true" href="./__android-update" class="btn primary">فحص التحديث</a></article>'
index,n=re.subn(r'<article class="panel installCard".*?</article>',card,index,count=1,flags=re.S)
assert n == 1 and 'mobile-app.html' not in index
sync=(target/"safe-cloud-sync.js").read_text()
assert 'source:`server`' in sync and 'مراجعة اختلاف النسخ' not in sync
(target/"index.html").write_text(index)
icon=root/"res"/"drawable"/"ratibi.png";icon.parent.mkdir(parents=True, exist_ok=True)
shutil.copy2(salary/"icons"/"app-192.png",icon)
print(f"Prepared canonical cloud-only assets for {version}.")
