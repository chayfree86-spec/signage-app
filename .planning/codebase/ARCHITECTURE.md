---
last_mapped_commit: 2b649a16270902b790c637452384285d2b9f7742
last_mapped_at: 2026-12-13
---
<!-- refreshed: 2026-12-13 -->

# Architecture

**Analysis Date:** 2026-12-13

## System Overview

```text
Android launcher / boot receiver                 Desktop browser
    -> MainActivity -> hosted /screen/                    |
                         |                                |
                    ScreenPage                       AdminPage
                         |                                |
                         +------ SignagePreview ----------+
                         |                                |
                         +------------ db.ts -------------+
                                        |
                   Browser localStorage / IndexedDB + Supabase
```

The static React app uses one entry point for administration and TV playback (`src/main.tsx`). The Android activity loads the deployed web player in a fullscreen WebView (`tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`). Both web pages call the same browser-side data module (`src/lib/db.ts`).

## Component Responsibilities

| Component | Responsibility | File |
|---|---|---|
| Web bootstrap | Normalize trailing slashes and choose the player for `/screen` or `?screen=1`. Render the admin for other paths. | `src/main.tsx` |
| Admin | Own settings, playlist and media-library state, active control tab, simulator mute and fullscreen state. | `src/pages/AdminPage.tsx` |
| Shop media controls | Upload and manage media, playlist membership, scheduling, order, duration, transitions and image fit. | `src/components/PlaylistManager.tsx` |
| Source and overlay controls | Edit YouTube items and playlists, QR content and general playback or connection preferences. | `src/components/YouTubeControl.tsx`, `src/components/QRCodeControl.tsx`, `src/components/GeneralSettings.tsx` |
| TV page | Fetch player state, subscribe to changes and resolve the current shop playlist. | `src/pages/ScreenPage.tsx` |
| Shared renderer | Play the selected content, handle playback progression, overlay QR codes and render standby. | `src/components/SignagePreview.tsx` |
| Data and sync | Define media, playlists and settings, map cloud rows, persist changes and cache media blobs. | `src/lib/db.ts` |
| Native shell | Apply immersive UI, keep the display awake, handle audio focus and retry page loading. | `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java` |

## Pattern Overview

**Overall** — Client-side single-page app with two entry surfaces and a thin native host (`src/main.tsx`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`).

- Pass settings and resolved media from pages into the shared player through props. Use `playbackRole` to preserve simulator-versus-screen behavior (`src/pages/AdminPage.tsx`, `src/pages/ScreenPage.tsx`, `src/components/SignagePreview.tsx`).
- Use the browser data module for domain types, cloud persistence and local caches. Supabase is reached from the browser (`src/lib/db.ts`, `src/lib/supabase.ts`, `README.md`).
- Keep Android responsibilities around activity lifecycle, TV launch, WebView and recovery UI (`tv-app/src/main/AndroidManifest.xml`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`).

## Layers

**Web page coordination** — `src/pages/AdminPage.tsx` and `src/pages/ScreenPage.tsx` are chosen by `src/main.tsx`. They own view state and subscribe to updates from `src/lib/db.ts`.

**Editor and playback UI** — `src/components/PlaylistManager.tsx`, `src/components/YouTubeControl.tsx`, `src/components/QRCodeControl.tsx` and `src/components/GeneralSettings.tsx` expose editing and callbacks. `src/components/SignagePreview.tsx` renders the media mode and QR overlay for both pages.

**Persistence** — `src/lib/db.ts` exposes settings, media and playlist operations. It uses browser storage and the Supabase client provided by `src/lib/supabase.ts`.

**Distribution** — `vite.config.ts` generates browser assets. `scripts/prepare-signage-build.mjs` prepares Apache-compatible static entries. `scripts/build-tv-apk.ps1` packages the separate Android host under `tv-app/`.

## Data Flow

### Admin edits to TV playback

1. `AdminPage` loads settings, a media library and playlists. It resolves the active playlist for the simulator and refreshes when entering the Media tab (`src/pages/AdminPage.tsx:71`, `src/pages/AdminPage.tsx:181`).
2. `PlaylistManager` calls `uploadMediaItem` for selected files and sends playlist edits through the page callback. `handlePlaylistsChange` applies the edits to React state and calls `savePlaylists` (`src/components/PlaylistManager.tsx:923`, `src/pages/AdminPage.tsx:213`).
3. `savePlaylists` syncs eligible locally stored files and cloud rows when configured, then writes the browser snapshot and dispatches update notifications. Image and video objects use the `images` and `videos` buckets, with media metadata in `media` and playlist rows in `playlists` (`src/lib/db.ts:607`, `src/lib/db.ts:1034`, `src/lib/db.ts:1116`).
4. The TV polls every three seconds and reloads on Supabase Realtime changes for `settings`, `playlists` and `media`. Browser storage, custom events, `BroadcastChannel`, focus, online and visibility changes also trigger loads (`src/pages/ScreenPage.tsx:95`).
5. The TV playlist loader joins cloud media and playlists, stores the playlist snapshot, prefers existing IndexedDB blobs and starts downloading eligible media in the background. The page races its sync against a four-second cached playlist timeout (`src/lib/db.ts:833`, `src/lib/db.ts:913`, `src/pages/ScreenPage.tsx:61`).
6. Both pages tick the schedule resolver every second. It prefers the first eligible scheduled playlist, then the first active manual playlist, then the default or first playlist. It uses the browser's local date and time (`src/lib/db.ts:1170`, `src/pages/AdminPage.tsx:189`, `src/pages/ScreenPage.tsx:166`).

### Settings and rendering

1. YouTube, QR and general controls supply partial settings through the admin page. `updateSettings` merges the snapshot locally and syncs when configured. Reads return local settings immediately and refresh from cloud in the background. A ten-second grace period protects recent local writes from cloud overwrite (`src/pages/AdminPage.tsx:229`, `src/lib/db.ts:293`, `src/lib/db.ts:330`, `src/lib/db.ts:358`).
2. `SignagePreview` selects YouTube IFrame playback when YouTube mode is enabled. The shop-media branch plays images and videos with transitions, slide timing and media events. QR state contributes an overlay. The renderer owns player progression and uses `playbackRole` for screen-versus-simulator behavior (`src/components/SignagePreview.tsx:89`, `src/components/SignagePreview.tsx:298`, `src/components/SignagePreview.tsx:969`).
3. Pure screen mode fills the viewport. The admin simulator and browser fullscreen overlay use `aspect-video` containers (`src/components/SignagePreview.tsx:1098`, `src/components/SignagePreview.tsx:1114`, `src/components/SignagePreview.tsx:1151`).

### Android launch and recovery

1. Launcher and Leanback launcher intents target `MainActivity`. The manifest also registers `BootReceiver` for boot, package replacement and quick boot broadcasts. The receiver starts `MainActivity` with task flags (`tv-app/src/main/AndroidManifest.xml`, `tv-app/src/main/java/com/chaychaupal/signagetv/BootReceiver.java`).
2. `MainActivity` loads the URL from Android string resources in a WebView with JavaScript, DOM storage and gesture-free media playback. Activity and audio focus changes can signal web playback to resume (`tv-app/src/main/res/values/strings.xml`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:60`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:147`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:228`).
3. Main-frame load errors show native status text and schedule a retry after eight seconds. SSL errors cancel navigation and show a secure-connection message. The page-finished callback hides the status overlay (`tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:31`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:165`).

**State Management** — React state holds UI and playback state. `localStorage` holds settings, playlist snapshots and optional runtime Supabase config. IndexedDB `SignageLocalDB` keeps media metadata and blobs. Supabase provides storage and database state across devices when configured (`src/pages/AdminPage.tsx`, `src/pages/ScreenPage.tsx`, `src/components/SignagePreview.tsx`, `src/lib/db.ts`, `src/lib/supabase.ts`).

## Key Abstractions

- **`MediaItem`, `Playlist`, `SignageSettings`** — Domain contracts and cloud mapping live in `src/lib/db.ts`. Reuse these contracts when adding an admin control and its matching TV behavior.
- **`resolveActivePlaylist`** — Shared selection policy with throttled writeback of `is_online` flags to local storage (`src/lib/db.ts:1170`). Both entry pages use this helper.
- **`SignagePreview`** — Shared display interface for `mediaList`, settings, transition style and playback role. Keep preview and TV playback behavior in this component when the change applies to both surfaces (`src/components/SignagePreview.tsx`).
- **Supabase client factory** — Prefer usable environment config, then browser-local config. Reuse the module instance until configuration changes (`src/lib/supabase.ts:27`, `src/lib/supabase.ts:51`).

## Entry Points

- **Web** — `index.html` mounts `src/main.tsx`. `scripts/prepare-signage-build.mjs` writes `dist/index.html`, `dist/screen/index.html` and `dist/.htaccess`, with route-specific asset prefixes for the legacy entry. `README.md` describes uploading `dist/` to the web server.
- **Native** — `tv-app/src/main/AndroidManifest.xml` names the activity and receiver under `tv-app/src/main/java/com/chaychaupal/signagetv/`. `scripts/build-tv-apk.ps1` builds and signs the APK from these sources.

## Architectural Constraints

- **Execution** — React effects, browser events and async persistence coordinate web playback. Android UI work and the delayed reload are tied to the main looper (`src/pages/ScreenPage.tsx`, `src/lib/db.ts`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:33`).
- **Shared module state** — The browser client is memoized in `src/lib/supabase.ts`, and `src/lib/db.ts` tracks active media blob URLs. No application-wide React store or circular layer dependency was detected in `src/main.tsx`, `src/pages/`, `src/components/` or `src/lib/`.
- **Working-tree orientation** — The Android manifest requests `portrait` and includes `android.window.PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY` on `MainActivity`; this describes its source configuration (`tv-app/src/main/AndroidManifest.xml`).
- **Planned scope** — `PLAN.md` proposes portrait simulator layouts, direct HLS, simultaneous live and shop playback, subscription-provider feasibility checks and a device-verified offline image. Current playback branches and native status behavior are in `src/components/SignagePreview.tsx` and `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`.

## Anti-Patterns

### Storage access from page startup

`src/pages/AdminPage.tsx:85` writes two sample-media metadata records directly to IndexedDB when the library is empty. It couples the page to schema details in `src/lib/db.ts:173`. For ordinary media persistence changes, use the data-layer operations such as `uploadMediaItem` and `fetchMedia` in `src/lib/db.ts`.

### Legacy integration names in cloud events

`settings-synced-from-drive` participates in active settings updates even though the Drive helpers are stubs and the Settings UI directs users to Supabase (`src/lib/db.ts`, `src/pages/AdminPage.tsx`, `src/pages/ScreenPage.tsx`, `src/components/GeneralSettings.tsx`). Keep publisher and listener changes coordinated when changing an event contract.

## Error Handling

- Cloud read and write failures are logged and generally retain browser fallback state. Preserve the distinction between browser persistence and successful cloud synchronization when consuming sync events (`src/lib/db.ts:833`, `src/lib/db.ts:1034`).
- Screen load failures are logged. Cached settings and playlists and the player's standby view cover missing or unavailable browser state (`src/pages/ScreenPage.tsx`, `src/components/SignagePreview.tsx:686`).
- Native page-load handling surfaces a status overlay, tries again for main-frame resource errors, and cancels invalid TLS navigation (`tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:165`).

## Cross-Cutting Concerns

- **Logging** — Browser `console` calls surface data and player issues. The native activity provides on-screen connection status (`src/lib/db.ts`, `src/components/SignagePreview.tsx`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`).
- **Validation** — The data layer checks MIME type or recognized file extension, YouTube controls parse supported video IDs, and the Supabase factory validates config before use (`src/lib/db.ts:102`, `src/components/YouTubeControl.tsx:50`, `src/lib/supabase.ts:9`).
- **Authentication** — The web entry directly mounts the admin and the browser Supabase client disables session persistence. Supabase access depends on provider-side permissions (`src/main.tsx`, `src/lib/supabase.ts:51`).

---

*Architecture analysis: 2026-12-13*
