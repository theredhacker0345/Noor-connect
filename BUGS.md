# QA Bug Tracker

Findings from the read-only multi-agent QA sweep (Dec 27 2026) plus direct verification.
Status: **2.7.2 released** — remaining items are minor/deferred. Version under test: 2.7.2 (`main` at `ac76ecb`), tag `v2.7.2` published.

Severity: **H** = user-visible breakage or wrong data, **M** = degraded UX / accessibility / efficiency.

---

## High

| # | File:line | Bug | Suggested fix | Status |
|---|---|---|---|---|
| H1 | `src/lib/location-state.ts:51-62` | `saveLocation()` hardcodes `source: location.isIpBased ? 'ip' : 'stored'` and drops `city`/`country`, clobbering `source: 'manual'` set by `usePrayerTimes.setManualLocation` and `'geolocation'` from GPS. Breaks `getUserLocation()` priority and mislabels GPS as "Manual". | Preserve `source`, `city`, `country` from the parsed stored record. | Fixed |
| H2 | `src/hooks/usePrayerTimes.ts:484-489`, `src/pages/Dashboard.tsx:45,93,343-350` | Dashboard runs two independent location hooks; `usePrayerTimes` fetches once on mount and never reacts to `useLocationState.setLocation()`/`detectLocation()`. Prayer end times, `PrayerCards`, `RamadanWidget`, `OfflinePrayerTimes` stay pinned to the old city after a city/GPS change. | Emit `location-changed` from `location-state.ts` on save and refetch in `usePrayerTimes` (and `GlobalPrayerAlarm`). | Fixed |
| H3 | `src/components/GlobalPrayerAlarm.tsx:152-155,389-400` | `fetchAndCachePrayerTimes` returns early when `cached-prayer-times.date === today`, ignoring location changes; web Adhan keeps old city's times for the rest of the day. Reminder times mix location wall clock with device wall clock. | Key cache on coords/method/timeZone and invalidate on location change; compute reminder instants from the zoned prayer `Date`. | Fixed |
| H4 | `src/lib/local-notifications.ts:537-556`, `src/hooks/usePrayerNotifications.ts:21-28`, `src/components/CitySearch.tsx:34-35` | Reschedule signatures include lat/lon but omit `timeZone`; `CitySearch` writes the *device* timezone for a foreign city, and timezone-only corrections never invalidate the schedule signature. | Include `timeZone` in both signatures; resolve the selected city's real timezone in `CitySearch`. | Fixed |
| H5 | `src/pages/Dashboard.tsx:283-315`, `src/hooks/usePrayerTimes.ts:376` | ISTRES cleanup effect runs after `usePrayerTimes`'s mount fetch has started; the in-flight fetch finishes and re-persists the deleted Istres coordinates. `resetToDefault()` hardcodes Karachi regardless of device timezone. | Run the check before mounting hooks (or gate saves with a cancellation flag); reset via `getFallbackLocationByTimezone(deviceTz)`. | Fixed |
| H6 | `src/lib/local-notifications.ts:165-210` | `getPrayerEndDate` parses the end wall-clock with device-local `setHours()` while `prayerDate` uses `zonedWallTimeToDate()`, so end-of-window reminders are skipped or hours off for a selected city in another timezone. | Pass `locationData.timeZone` and use `zonedWallTimeToDate` for both. | Fixed |
| H7 | `src/components/GlobalQuranPlayer.tsx:95-130` | `URL.createObjectURL(blob)` is never revoked, and the source-sync effect depends on `isPlaying`. Every pause/resume of an offline-cached surah creates a new blob URL → `audio.load()` restarts from 0 while global `progress` restores the stale slider. Also leaks object URLs. | Cache/revoke object URLs keyed by `(reciter.id, surahNumber)`; remove `isPlaying` from the effect deps. | Fixed |
| H8 | `src/lib/nasheed-catalog.ts:57-102`, `src/components/GlobalNasheedPlayer.tsx:266-299`, `src/lib/global-nasheed.ts:45-65` | Attestation proof (`c`/`n`) and expiry are baked into `currentTrack.url` and persisted/restored from `localStorage` and `queue`. When the proof expires, `handleError` only appends `&_retry=<ts>` to the dead URL 3 times → permanent playback failure and cache-bust misses. | On expired-proof/401 errors, refresh the proof and remap the track URL before retrying. | Fixed |
| H9 | `src/components/GlobalRadioPlayer.tsx:202-251` | Retry `setTimeout` closes over stale `globalRadio` and `retryCount`; switching or closing station during the 1.5 s delay lets the old retry overwrite the new station's `src` and resurrect stopped radio. | Track active station in a ref, cancel pending retry on station change, use a `retryCount` ref. | Fixed |
| H10 | `src/pages/HadithVerify.tsx:191,199` | `t("verifyCopied")` is missing from all 9 locales — i18next renders the literal `verifyCopied` in copy/share toasts. (`copiedToast` already exists.) | Use `t("copiedToast")` or add `verifyCopied` to all 9 locales. | Fixed |
| H11 | `src/pages/NasheedPlayer.tsx:415-419` | Active tab count badge uses `bg-white/25 text-white` on a `bg-background` (white in light theme) active tab → count invisible in light mode (regression from our contrast fix). | Theme-aware badge: `bg-emerald-100 text-emerald-700 dark:bg-white/25 dark:text-white`. | Fixed |
| H12 | `src/pages/NasheedPlayer.tsx:338,341` | Search icon uses physical `left-4` and input `pl-11` → icon/padding on the wrong side in Arabic/Urdu RTL. | Use logical utilities `start-4` / `ps-11`. | Fixed |
| H13 | `src/components/PremiumDashboard.tsx:108-123,353` | `LiveClock` renders device-local wall clock next to prayer times of a selected city in another timezone (e.g. 15:41 device time beside London's 12:03 Dhuhr), contradicting the "IN 1h 16m" countdown. | Derive the clock from `location.timeZone` via `zonedNowHhmm`. | Fixed |
| H14 | `src/components/NativePdfViewer.tsx:258-305` | PDF.js `getDocument` promise can stay pending without rejecting (chunked/streamed archive.org PDFs), leaving the reader on "Loading PDF..." forever with no fallback. | Race the document promise with a 25 s timeout, abort the task and fall back to the browser's native PDF viewer. | Fixed |
| M11 | `src/components/hadith/HadithCollections.tsx:19-28` | Collection search only indexes English title/author/description, so Arabic queries like "بخاري" return "no collections found" despite the collection being present. | Include `collection.arabicTitle` in the filter. | Fixed |
| M12 | `src/components/GlobalNasheedPlayer.tsx:165-177,397` | After a buffering stall followed by a pause, the mini-player stays on "Buffering…" with a spinner even though the audio is loaded; pressing play does nothing because the play effect requires status `ready`. | Allow resume from `buffering`, reset status to `ready` on pause when data is available, and only show buffering while actually playing. | Fixed |

---

## Medium

| # | File:line | Bug | Suggested fix | Status |
|---|---|---|---|---|
| M1 | `src/hooks/usePrayerTimes.ts:241-243,255-257,417-419` | `setManualLocation` can be silently overwritten by an in-flight mount fetch that calls `saveLocation(finalLocation)` with old coordinates. | Monotonic location/request generation token; ignore stale fetches. | Fixed |
| M2 | `src/sw.js:262-275`, `src/components/GlobalPrayerAlarm.tsx:310-314`, `src/lib/local-notifications.ts:625-650` | SW compares location wall-clock `PRAYER_TIMES` against device-local `now.getHours()`, firing an extra wrong-time Adhan on top of scheduled/native ones. | Disable SW `checkPrayerTimes` when scheduled notifications are active, or dedupe with a shared tag + timezone. | Deferred |
| M3 | `src/components/GlobalNasheedPlayer.tsx:218-237,408-413` | 1 Hz `lastStateUpdateRef` throttle spans track switches, so `progress`/`duration` briefly show the previous track; mini progress bar width isn't reset on new track load. | Reset throttle timestamp, `seekValue`, bar width and `setDuration(0)` on `currentTrack?.url` change. | Fixed |
| M4 | `src/components/GlobalRadioPlayer.tsx:160-195` | `handlePlaying` unconditionally resets `sessionStartTime` after buffering stalls without folding elapsed time into `accumulatedTime`; `handlePause` double-counts on programmatic pauses. | Only set `sessionStartTime` when null; distinguish user pause from source switch. | Fixed |
| M5 | `src/components/GlobalRadioPlayer.tsx:92-153`, `460-500` | Media Session effect depends on whole `globalRadio` object (re-registers on every render); `isTransitioning.current = false` in `finally` runs before async `audio.play()` settles. | Depend on `currentStation`/`isPlaying` only; clear flag in `.finally()` of the play promise. | Fixed |
| M6 | `src/components/GlobalQuranPlayer.tsx:229-246`, `src/components/GlobalNasheedPlayer.tsx:339-359` | Media Session handlers incomplete (`nexttrack`/`previoustrack`/`stop`/`seekto`), `playbackState` never synced; lock-screen/headset next/prev can't advance surahs. | Register ref-backed handlers and sync `playbackState`. | Partially fixed |
| M7 | `src/pages/Profile.tsx:404-408`, `src/pages/NasheedPlayer.tsx:60-69` | Clickable `<div onClick>` rows without `role="button"`/`tabIndex`/key handler are keyboard-inaccessible. | Use `<button>` or add role/tabIndex/Enter+Space. | Fixed |
| M8 | `src/pages/HadithVerify.tsx:275-282` | Unnamed icon-only back button; arrow not mirrored in RTL. | `aria-label={t("goBack")}` and `rtl:rotate-180` on the icon. | Fixed |
| M9 | `src/pages/NasheedPlayer.tsx:114,126,307,352,358,390` | Hardcoded English `title`/`aria-label`/`Clear cache` where i18n keys already exist; cache button has only `title`. | Replace with `t(...)` and add `aria-label`. | Open |
| M10 | `src/components/AppBar.tsx:33,37`, `src/pages/SettingsSubPage.tsx:269`, `src/pages/Profile.tsx:335,434` | `aria-label="Back"` is English-only; directional arrows lack `rtl:rotate-180`. | Use `t("goBack")` via `useI18n()` and add `rtl:rotate-180`. | Fixed |

---

## Visual / RTL findings (code-level; vision model could not open PNGs)

| # | File:line | Bug | Suggested fix | Status |
|---|---|---|---|---|
| V1 | `src/components/BottomNav.tsx` | Nav order not RTL-reversed for Arabic/Urdu; flexbox reverses row automatically but expected Home-centered order isn't enforced. | Reverse `navItems` when `isRTL` or add `flex-row-reverse` on RTL. | Closed (non-bug) |
| V2 | `src/pages/SettingsSubPage.tsx:264-270` | Back button uses physical `-ml-2` and unflipped `ArrowLeft` in RTL. | `rtl:rotate-180` on icon; logical `me-2`/`-ms-2`. | Fixed |
| V3 | `src/pages/SettingsSubPage.tsx:999-1010` | 4th contributor card has `gap-3` on both outer and inner flex vs other cards (inconsistent spacing). | Normalize all 4 card classNames. | Fixed |
| V4 | `src/pages/Profile.tsx:434` | Chevron hover transform `group-hover:translate-x-0.5` nudges wrong way in RTL. | Add `rtl:-translate-x-0.5`. | Fixed |
| V5 | `src/components/GlobalNasheedPlayer.tsx:393-397` | Mini-player seek math measures from `rect.left` always; mirrored seek position in RTL. | Invert percentage when `document.dir === 'rtl'`. | Fixed |
| V6 | `src/index.css:322-329` | Global scrollbar hidden; horizontal artist chip row has no scroll affordance. | Thin scrollbar or fade hint on `overflow-x-auto`. | Closed (intentional) |
| V7 | `src/components/hadith/CollectionCard.tsx:27-77`, `src/components/hadith/HadithBookView.tsx:126-230`, `src/components/GlobalNasheedPlayer.tsx:461-464` | English data (collection titles/descriptions/dates, mini-player titles) reorders under `html[dir=rtl]` — "99 Names Of Allah" → "Names Of Allah 99", "256 AH / 870 CE" → "AH / 870 CE 256", trailing punctuation jumps to line start. | Add `dir="auto"` to dynamic text nodes so each string picks its own base direction. | Fixed |
| V8 | `src/components/hadith/HadithCollections.tsx:67-72`, `src/components/hadith/HadithBookView.tsx:180,225-230` | Hadith search icons pinned to `left-3` with `pl-10`, and collection back arrow not flipped in RTL. | Use logical `start-3`/`ps-10` and `rtl:rotate-180`. | Fixed |

(Also duplicates H12/M10 above; visual report's "file path mismatch" was a prompt path typo, not a real bug.)

## Not reproduced (verified in browser)

- **`GlobalQuranPlayer.tsx` detached `<audio>` node on null → active transition** (media audit, claimed CRITICAL): empirically tested close → replay → `ended`; state advanced from surah 1 → 2 correctly. React appears to reuse the `<audio>` element. Keep an eye on it, but no action needed now.

---

## Notes

- i18n parity is intact: 9 locale files × 1666 keys, no empty values; `scripts/ui-strings.json` (381 keys) matches `en.json`.
- No 24-hour expiry leftovers remain in the prayer/location subsystem (remaining `24h` TTLs are Qibla declination/unrelated caches).
- `AudioPlayer.tsx`, `components/QuranAudioPlayer.tsx`, `components/QuranAudio/QuranAudioPlayer.tsx`, `lib/quran-audio.ts` are unreferenced dead code, not live bugs.
