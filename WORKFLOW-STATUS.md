# CI Workflow Status

## Current workflows

The repository uses **GitHub Actions** for PR quality gates and releases, plus a **GitLab CI** pipeline that builds a test APK.

### GitHub Actions (`.github/workflows/`)

| Workflow | Trigger | Purpose |
|---|---|---|
| `pr-validation.yml` | PR to `main` | Lint, typecheck both TS projects, Vitest unit tests, production build |
| `lint-typecheck.yml` | push/PR to `main` | ESLint, both TS project checks, unit tests |
| `npm-audit.yml` | weekly / manual | `npm audit --audit-level=high` (informational; remaining advisories need breaking major upgrades) |
| `codeql-analysis.yml` | push/PR/weekly | CodeQL for JavaScript/TypeScript, Java/Kotlin and Rust |
| `apk-size-check.yml` | schedule / manual | Unsigned APK size report |
| `build-apks-signed.yml` | manual | Signed release APK using repository secrets |
| `translation-sync.yml` | push/PR touching locales | Verifies all locale files have identical keys to `en.json` |
| `vercel-preview.yml` | PR | Preview deployment |
| `labeler.yml`, `welcome-bot.yml`, `stale-issue-closer.yml` | various | Repository housekeeping |

### GitLab CI (`.gitlab-ci.yml`)

- Manual job `build-apk` builds the `fossRelease` APK with a **throwaway test key** (password `testtest`).
- It is for smoke-testing only — never ship that artifact. F-Droid and Google Play re-sign with their own keys.

## Signed release setup

`build-apks-signed.yml` expects four GitHub secrets:

1. `KEYSTORE_BASE64`
2. `KEYSTORE_PASSWORD`
3. `KEY_ALIAS`
4. `KEY_PASSWORD`

The Android build flavor is `foss` (F-Droid compatible); Gradle emits an unsigned APK when no signing properties are supplied.
