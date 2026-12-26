# Ratibi Cloud Android
Package: com.baselghanem.ratibi.cloud. This is a separate replacement for the
legacy com.baselghanem.ratibi APK (old signing key unavailable).
Version 1.0.3 / 10003. All financial data uses the authenticated cloud source;
the embedded salary web app reads server state and requires confirmed saves.
No legacy app data is imported. Do not change the cloud account or database.
Web changes do not automatically replace embedded APK assets; publish a signed native update for each approved mobile release. The app checks once on launch and offers installation only when a newer signed release is available.
For each update, refresh salary web assets from the verified Money main
commit, strip the browser-to-APK redirect/PWA installation, retain the native
update card, increment versionCode and versionName, and build using build.sh.
Use the original Cloud release PKCS12 key and alias money, not a new key.
Key and password are private backups; never commit or distribute either.
Verify that apksigner reports the same release certificate SHA-256:
01b5be1375b59b49e20cee926d1308d94adc9021d28742c9628d9e1076aee894
Publish the signed Ratibi.apk under downloads/ratibi-cloud/<version>/Ratibi.apk;
update downloads/ratibi-cloud/latest.json only after validating digest,
package, versionCode and signer. Never point the legacy channel at this APK.
