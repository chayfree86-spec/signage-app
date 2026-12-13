---
last_mapped_commit: 2b649a16270902b790c637452384285d2b9f7742
last_mapped_at: 2026-12-13
---
# Testing Patterns

**Analysis Date:** 2026-12-13

## Test Framework

**Runner:** No automated runner or test script is configured in `package.json`. No Gradle project or Android test runner is defined under `tv-app/`. The PowerShell entry point `scripts/build-tv-apk.ps1` compiles and packages the app.

**Assertion Library:** Not detected in `package.json` or the Android source tree under `tv-app/src/`.

**Run Commands:**

```bash
npm run lint                                  # Available ESLint script
./node_modules/.bin/tsc --noEmit --pretty false # Static TypeScript check
npm run dev                                   # Vite server for browser smoke checks
npm run start                                 # Vite preview of existing dist output
```

- `npm run lint` and the TypeScript command both exited successfully during mapping. A targeted `./node_modules/.bin/eslint src/main.tsx` reported that `src/main.tsx` had no matching configuration. The lint config in `eslint.config.mjs` defines only global ignores.
- Browser, build, provider, and Android runtime checks were outside this mapping run. `README.md` and `package.json` document browser and packaging commands. No test watch or coverage commands are defined in `package.json`.

## Test File Organization

**Location:** No test suites or test directories were detected in the tracked and non-ignored files. Web implementation lives under `src/`. Android main sources live under `tv-app/src/main/` with no detected `src/test` or `src/androidTest` counterparts.

**Naming:** No established `*.test.*` or `*.spec.*` convention was detected under `src/`, `scripts/`, or `tv-app/`.

## Test Structure

**Suite Organization:** Not applicable. `package.json` defines no test entry point, and the repository has no automated suites.

**Patterns for verification:**

- Open `/` and `/screen/` in two same-origin tabs when checking browser storage and cross-tab updates. Also check `/?screen=1` when routing changes. See `src/main.tsx` and `src/pages/ScreenPage.tsx`.
- Use a fresh browser profile for a clean state and an existing-state profile for compatibility checks. For reload and offline cases, retain the localStorage and IndexedDB data written by `src/lib/db.ts`.
- Observe the TV player itself when verifying playback, settings, or ordering changes. Both `src/pages/AdminPage.tsx` and `src/pages/ScreenPage.tsx` use `src/components/SignagePreview.tsx`, and the screen route adds its own polling and timing behavior.

## Mocking

**Framework:** Not detected in `package.json` or `tv-app/`.

**Patterns:** No automated mock harness is present. `src/pages/AdminPage.tsx` contains two sample media records for a first launch with an empty media library. Their image URLs are external and the records may be written to IndexedDB.

**What to Mock:** For focused future tests, control the clock in `resolveActivePlaylist` and stub cloud queries or storage at the `src/lib/supabase.ts` and `src/lib/db.ts` boundaries. Use explicit delayed and rejected responses when exercising fallbacks.

**What to Exercise in a Browser:** Real `localStorage`, IndexedDB, and `BroadcastChannel` behavior matter to cross-tab and fallback paths in `src/pages/ScreenPage.tsx` and `src/lib/db.ts`. Media decoding, YouTube iframe playback, and Android lifecycle behavior need runtime checks of `src/components/SignagePreview.tsx` and `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`.

## Fixtures and Factories

**Test Data:** No fixture or factory files were detected under `src/`, `scripts/`, or `tv-app/`. For manual checks, create a small image, a short playable video, and playlists with current and expired schedule windows. Use the `MediaItem`, `Playlist`, and `SignageSettings` types from `src/lib/db.ts` to represent persisted cases.

**Location:** Application defaults live in `src/lib/db.ts` and `src/pages/ScreenPage.tsx`. Production first-launch sample images are declared in `src/pages/AdminPage.tsx`.

## Coverage

**Requirements:** None enforced. No coverage tooling is configured in `package.json`, and no repository CI workflow was detected.

**View Coverage:** Not applicable. `package.json` supplies no coverage command.

## Test Types

**Unit Tests:** No suites detected. Logic that can be checked independently includes media type inference and scheduling in `src/lib/db.ts`, QR parsing in `src/components/QRCodeControl.tsx`, and YouTube URL parsing in `src/components/YouTubeControl.tsx`. Scheduling uses the browser's local date and time. Cover inclusive start and end boundaries, overlapping matches, and manual or default fallback when adding schedule regression tests.

**Integration Tests:** No suites detected. Use the following manual flows when changing web behavior.

| Flow | Verify | Relevant files |
| --- | --- | --- |
| Media and playlist editing | Upload an image and short video, reorder enabled items, change duration or transition, then reload and compare the saved state and screen sequence. Verify a disabled item is skipped. | `src/components/PlaylistManager.tsx`, `src/lib/db.ts`, `src/components/SignagePreview.tsx` |
| Screen synchronization | Change the active playlist or QR settings from the admin tab. Observe the open screen tab and reload to confirm the saved state. For configured cloud environments, use another browser profile or device when assessing provider sync. | `src/pages/AdminPage.tsx`, `src/pages/ScreenPage.tsx`, `src/lib/db.ts` |
| Cached playback and recovery | Warm the screen cache with playable media, interrupt connectivity, check fallback behavior, then restore connectivity and verify updates resume. Compare with a fresh profile to see the standby behavior. | `src/pages/ScreenPage.tsx`, `src/lib/db.ts`, `src/components/SignagePreview.tsx` |
| QR and YouTube | Confirm a QR code's data, position, and visibility after reload. Verify YouTube selection, looping, and mute on the player. Use old persisted QR text when checking compatibility. | `src/components/QRCodeControl.tsx`, `src/components/YouTubeControl.tsx`, `src/components/SignagePreview.tsx` |
| Static deployment | Verify `/` and `/screen/` load appropriate assets from the deployed static tree. Include the target legacy browser or WebView when changes affect bundle generation, static paths, or syntax support. | `vite.config.ts`, `scripts/prepare-signage-build.mjs`, `dist/index.html`, `dist/screen/index.html` |

**E2E Tests:** No browser automation or Android instrumentation was detected. For wrapper changes, validate launcher entry, portrait layout, immersive playback, recovery after an interrupted connection, and pause/resume on the target Android TV. If boot launch is in scope, verify it on the target OS with `BootReceiver.java` and `tv-app/src/main/AndroidManifest.xml`. Packaging through `scripts/build-tv-apk.ps1` requires its Windows PowerShell, Android SDK, and JDK tools.

## Common Patterns

**Async Testing:** `src/pages/ScreenPage.tsx` attempts a cached playlist fallback after four seconds, polls every three seconds, and reevaluates active schedules once per second. Use observable state transitions when validating these paths. Include foreground resume and online events when verifying listener changes. For lifecycle changes, exercise a remount and confirm updates continue without duplicate subscriptions.

**Error Testing:** Exercise a delayed sync, a rejected or unavailable data source, invalid cached JSON, and unavailable media as separate cases. Check the renderer's fallback and recovery in `src/pages/ScreenPage.tsx`, `src/lib/db.ts`, and `src/components/SignagePreview.tsx`. On Android, verify that a main-frame load failure shows the connection overlay and recovers after retry in `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`.

---

*Testing analysis: 2026-12-13*
