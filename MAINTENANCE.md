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

## v2.7.1 QA pass (hands-on, full-app)

A real-user pass across every screen on top of the 2.7.1 feature work fixed:

- **Dashboard clock** — shows the selected city's time instead of the phone's (was inconsistent with the prayer times beside it).
- **RTL (Arabic/Urdu)** — English data keeps its reading order in Hadith cards/pages and the nasheed mini-player; Hadith search icons and back arrows mirror; toggle switches move in the RTL direction.
- **Accessibility** — nasheed, Quran and radio player buttons now carry translated screen-reader labels in all 9 locales.
- **Nasheed player** — no longer sticks on "Buffering…" after a pause; resume works, and the expired-proof refresh path is covered.
- **E-Books** — PDF.js stalls now time out after 25 s and fall back to the browser's native PDF viewer.
- **Hadith search** — Arabic collection titles (e.g. "بخاري") are searchable.
- **Location/alarms** — saved location source preserved, stale fetches can't overwrite a new city, reminders/alarms use the selected city's timezone.
- **Players/radio** — revoked cached Quran blob URLs, cancelled stale radio retries, fixed listening-time double counting.
- **Settings** — higher-contrast toggle switches and room for the bottom nav/mini-player.
- **Screenshots** — phone-shaped 780×1688 captures in `assets/screenshots` and Fastlane (`scripts/capture-phone-shots.mjs`).

`BUGS.md` tracks each finding with file:line, status and the non-bugs that were investigated.

Run `npm ci && npm test -- --run && npm run build` to verify locally.
