# SafeMine AI 1.0.0

Offline Android app for health, safety and environment management on a mine: risk assessments, inspections, incidents, near misses, observations, corrective actions and analytics. Package `com.safemine.ai`, Android 7.0 or later.

- `www/core.js` storage, roles, risk rules, L.I. 2182 reporting duties, injury rates. `lib.js` hazard library, checklists, regulation text. `brain.js` the on-phone assistant. `app.js` screens. `forms.js` entry forms and buttons. `files.js` PDF, Excel, backup and phone-to-phone files. `practice.js` made-up records.
- `android/` the Android side: encrypted record store, camera, file sharing, icon, build script.
- `test/run.mjs` automated test in a phone-sized browser. `test/assistant.mjs` measures the assistant on 50 sentences it was not built from. In `lib/` run `npm install` first.

Build: `android/build.sh` on Ubuntu with `openjdk`, `aapt`, `dalvik-exchange`, `zipalign`, `apksigner` and `android-sdk-platform-23` installed. Raise `versionCode` and `versionName` in `android/AndroidManifest.xml` for each release.

**Signing key:** `android/release.jks` and `android/keystore-password.txt`. Every update must be signed with this key or phones will refuse it. Keep them private and never put them on GitHub (`.gitignore` leaves them out).

The vehicle and machine checklists and the No Go rules come from SafeCheck; locations and targets from HSE-Management-App.

Third party: jsPDF and jsPDF-AutoTable (MIT), Atkinson Hyperlegible Next and Noto Sans (SIL Open Font License 1.1).
