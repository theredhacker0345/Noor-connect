# Maintenance Notes

A quality pass on top of v2.7.0 fixed the following, with a review → fix → review → commit cycle per item:

- **Android data loss on upgrade** — the WebView data directory is no longer versioned, so localStorage (settings, progress, bookmarks, backups) survives app updates.
- **Selected adhan never played** — removed a double `public/` prefix that made every non-default adhan fall back to the bundled Makkah recording.
- **Exact-alarm permission** — now checked before requesting exact alarms; inexact alarms are upgraded when permission is granted (settings result or system broadcast).
- **Tauri desktop IPC** — adhan command input is validated (extension allowlist, strict timestamp, sanitized unit text, bounded payloads); a real CSP replaces the disabled one.
- **Service worker** — messages are accepted only from same-origin clients and notification clicks can only open same-origin URLs.
- **Privacy defaults** — OS cloud backup off on Android, unused background-location permission removed, receivers unexported, cleartext traffic disabled.
- **Security hygiene** — the client-side Islamic API key and its endpoints were removed (offline fallbacks are the single source); `jspdf` upgraded to v3.
- **Build & tests** — all TypeScript errors fixed, dead code removed, broken npm scripts removed, real CI typechecking, 13 Vitest unit tests, CodeQL now scans Rust, and production bundles drop console noise.
- **Languages** — Simplified Chinese added, bringing the UI to 9 fully synced locales.

Run `npm ci && npm test -- --run && npm run build` to verify locally.
