# CI / Build Status

## Summary

The **main repository is GitLab** (`theredhacker0345/Noor-connect`); GitHub is a mirror. GitLab CI is the canonical pipeline, but its free minutes are exhausted, so release artifacts are currently built on-demand with **Sandcovery** (ephemeral 8-vCPU boxes) and uploaded to the GitLab release manually.

### GitLab CI (`.gitlab-ci.yml`)

| Stage | Job | Purpose |
|---|---|---|
| verify | lint / typecheck / tests | Fast gate before builds |
| build | `build:web` | PWA + static site (`dist/`) |
| build | `build:apk` | F-Droid `fossRelease` APK (test-signed unless keystore secrets are set; verifies zipalign + apksigner) |
| build | `build:linux` | `.deb` + `.AppImage` + tar.gz via Tauri v2 |
| release | publishes the GitLab release on tag pushes |

`release` runs on tag pushes and attaches the build artifacts to the release.

### F-Droid
- Metadata: `metadata/com.noorconnect.app.yml` (`CurrentVersion: 2.7.2`, `CurrentVersionCode: 19`, `UpdateCheckMode: Tags`, `AutoUpdateMode: Version v%v`).
- F-Droid builds and signs its own APK from the `v2.7.2` tag; the app's `AuthorName` MR is `!61729`.

### GitHub Actions (mirror)
- Used for PR quality gates, CodeQL, npm audit, labeler and Vercel previews. The `build-apks-signed.yml` workflow is **not** the release path (GitHub Actions minutes are also exhausted).

### Signed release setup (manual / Sandcovery)
1. Spin up an 8-vCPU Sandcovery box (`node:24`, 90 min TTL).
2. Clone the tag, install JDK 17 + Android SDK 36 + Tauri system libs, build web → APK → deb/AppImage.
3. Download artifacts, verify SHA-256, upload to GitLab (uploads API for <100 MB, generic package registry for larger files).
4. Create the GitLab release with asset links (omit `released_at` so GitLab collects evidence).
5. Destroy the sandbox.

### Verification
Run `npm ci && npm test -- --run && npm run build` locally to verify.
