# 🛠️ Building Signed APKs

The primary release pipeline is **GitLab CI** (`.gitlab-ci.yml`); GitHub is a mirror and its Actions minutes are exhausted. When CI quota is unavailable, release APKs are built on **Sandcovery** (ephemeral 8-vCPU boxes) following the exact steps in `.gitlab-ci.yml` (`build:apk`).

## 📋 Prerequisites

1. **GitLab repository** access (`theredhacker0345/Noor-connect`) or a Sandcovery account.
2. **Keystore secrets** (optional): `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`. Without them the build is unsigned/test-signed (F-Droid builds its own signed APK).
3. **Tooling**: Node 22, JDK 17, Android SDK 36, `zipalign` + `apksigner`, and (for Linux) Tauri v2 system libraries + Rust.

## 🔐 Setup Secret Instructions

### 1. Create Secrets in GitHub:

**Settings → Secrets and variables → Actions → New repository secret**

| Secret Name | Description | How to get |
|-------------|-------------|------------|
| `KEYSTORE_BASE64` | Your keystore file (base64 encoded) | Use `base64 -w 0 <your-keystore.jks` |
| `KEYSTORE_PASSWORD` | Keystore password | Your keystore password |
| `KEY_ALIAS` | Key alias | Your key alias |
| `KEY_PASSWORD` | Key password | Your key password |

### 2. Convert Keystore to Base64:

```bash
# On your local machine
cd /path/to/your/keystore
base64 -w 0 noorconnectjks > keystore-base64.txt

# Copy the output and add to KEYSTORE_BASE64 secret
```

## 🚀 Build Workflow

The workflow is configured to run automatically when:

- **Tags are pushed** (`refs/tags/*`)
- **Manually triggered** via `workflow_dispatch`

**Repository:** `.github/workflows/build-apks-signed.yml`

## 📦 Build Outputs

The workflow produces two APK variants:

1. **Standard Release APK**
   - Path: `android/app/build/outputs/apk/release/app-release.apk`
   - Includes all Google Play services

2. **F-Droid Release APK**
   - Path: `android/app/build/outputs/apk/fossRelease/app-fossRelease.apk`
   - Pure FOSS, no proprietary Google dependencies

## 📦 Artifact & Release Management

### GitHub Artifacts:
- Uploaded automatically after successful build
- Available for 30 days
- Can be downloaded from Actions tab

### GitHub Releases:
- Automatically created for each tag push
- Includes both APK variants as release assets
- Named: `noor-connect-<version>-standard.apk` and `noor-connect-<version>-fdroid.apk`

## 🔍 Troubleshooting

### Common Issues:

1. **Keystore not found**
   - Verify `KEYSTORE_BASE64` contains valid base64 data
   - Check file permissions: `chmod 600 android/keystore/noorconnectjks`

2. **Build failing with signing errors**
   - Ensure keystore secrets match your local keystore
   - Verify all passwords are correct

3. **No artifacts uploaded**
   - Check GitHub Actions logs for build output
   - Verify workflow runs completed successfully

### Debug Commands:

```bash
# Check if keystore was decoded correctly
cd android
ls -la keystore/

# Check local.properties content
cat local.properties

# Manually test build
cd android
./gradlew assembleRelease
./gradlew assembleRelease -Pfoss=true
```

## 🤝 Contributing

1. Fork the repository
2. Add your keystore secrets to your fork
3. Push a tag to trigger the build
4. Download artifacts from GitHub Actions or Releases
