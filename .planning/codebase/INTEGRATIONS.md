---
last_mapped_commit: 2b649a16270902b790c637452384285d2b9f7742
last_mapped_at: 2026-12-13
---
# External Integrations

**Analysis Date:** 2026-12-13

## APIs & External Services

**Supabase**

- The static web client initializes `@supabase/supabase-js` on demand in `src/lib/supabase.ts` with a project URL and anon key. `src/lib/db.ts` is the data, storage and synchronization boundary for admin and player code.
- The TV subscribes to PostgreSQL change notifications through the `tv-screen-live-updates` channel for `public.settings`, `public.playlists` and `public.media`. It also reloads on a three-second interval and on focus, visibility and online events in `src/pages/ScreenPage.tsx`.
- Supabase table and bucket setup and Realtime publication are deployment-side dependencies implied by these calls. No SQL provisioning or policy files were detected alongside `src/lib/db.ts`.

**YouTube**

- `src/components/YouTubeControl.tsx` parses video links, derives fallback titles locally and loads thumbnail images from `img.youtube.com`. `src/components/SignagePreview.tsx` embeds videos from `www.youtube.com` and loads its IFrame Player API for playback, progress, audio and playlist advancement. The client requests no YouTube Data API key, OAuth or metadata API.
- The current preview selects YouTube playback or shop media through its settings and rendering branches in `src/components/SignagePreview.tsx`. `PLAN.md` proposes concurrent portrait player regions, direct HLS, and provider feasibility work for Netflix and JioHotstar. Those entries describe planned work.

**Google Drive**

- The settings surface retains Drive controls but exposes a static disabled status and reports that configuration and Google sign-in require a backend in `src/components/GeneralSettings.tsx`. The Drive configuration, reads and writes in `src/lib/db.ts` return disabled or empty results. No active Google OAuth or Drive SDK is present in `package.json`.

**Other HTTP resources**

- The web entry and generated entry HTML request the Archivo font from Google Fonts in `index.html` and `scripts/prepare-signage-build.mjs`. Admin seed media uses remote Unsplash images for an empty library in `src/pages/AdminPage.tsx`.
- `src/components/QRCodeControl.tsx` builds payloads for links, social, Wi-Fi and other QR types. `src/components/SignagePreview.tsx` renders them as local SVG with `qrcode.react`.

## Data Storage

**Database**

- `src/lib/db.ts` uses Supabase Postgres through the JS client. Reads select the first row from `settings`. Writes update an existing row or insert one. Cloud playlist state resides in `playlists`, including its item list, and media metadata resides in `media`. The player merges playlist items with media metadata by ID.
- Settings are read immediately from localStorage and refreshed from Supabase in the background. The local snapshot records recent writes to avoid premature cloud overwrite. Playlist fetches use Supabase where available and fall back to browser data. Writes keep a local snapshot even if cloud synchronization fails in `src/lib/db.ts`.

**File storage**

- `src/lib/db.ts` stores admin uploads as local Blobs first and uploads eligible items during playlist synchronization. Its Supabase Storage code chooses `images` or `videos` by type, names objects using the media ID and original extension, upserts objects, then publishes returned public URLs in media metadata. The library also has a direct cloud upload helper.
- `SignageLocalDB` version 1 in `src/lib/db.ts` uses IndexedDB stores `media_meta` and `media_files` keyed by ID. localStorage contains settings, playlist snapshots, browser-local Supabase configuration and playback status through `src/lib/db.ts`, `src/lib/supabase.ts`, `src/components/YouTubeControl.tsx` and `src/components/SignagePreview.tsx`.

**Caching**

- `src/lib/db.ts` resolves cached TV media into document-local Blob URLs. It downloads eligible remote URLs in the background, prioritizing the first active item in the resolved playlist, with a 15-second timeout per Fetch. IndexedDB copies survive across sessions of the same origin and browser profile. Items without a cached Blob can use their remote URLs.
- Browser data caching applies after the player page can execute. The native wrapper displays a status message and retries an unreachable page in `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`. A native, versioned offline fallback image and device acknowledgment are proposals in `PLAN.md`.

## Authentication & Identity

- App-level sign-in was not detected. `src/main.tsx` mounts the admin view without an authentication route guard. `src/lib/supabase.ts` uses the browser anon key and sets `persistSession: false`.
- Cloud access follows deployed Supabase project permissions for the anon role. `src/lib/db.ts` issues settings, playlist and media reads and writes as this client, and expects readable public object URLs. This source does not define deployed table or bucket policies.
- The native TV player loads an HTTPS URL from `tv-app/src/main/res/values/strings.xml` and has no native device enrollment path in `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`.

## Monitoring & Observability

- `src/lib/db.ts` and the pages report fetch, upload, playback and synchronization failures to the browser console. `src/components/PlaylistManager.tsx` listens to local synchronization events to update its UI.
- The native WebView wrapper displays connection and secure connection status in `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`. No external error tracking or analytics SDK is declared in `package.json`.
- The local progress state in `src/components/SignagePreview.tsx` uses browser-local messaging and storage. Cross-device TV acknowledgment and operational status reporting are proposed in `PLAN.md`.

## CI/CD & Deployment

- `README.md` documents uploading `dist/` to a web server. `scripts/prepare-signage-build.mjs` generates legacy-first admin and screen entries, rewrites and no-cache headers for HTML on Apache. The repository tracks the generated deployment files under `dist/`.
- The native APK is a separate artifact produced by `scripts/build-tv-apk.ps1`. Its configured WebView target is `https://tv.chaychaupal.com/screen/` in `tv-app/src/main/res/values/strings.xml`.
- No repository CI pipeline or infrastructure deployment config was detected. `package.json`, `README.md` and `scripts/build-tv-apk.ps1` describe local build entry points.

## Environment Configuration

- Cloud sync optionally uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` accepted as alternatives. Usable build-time values take priority over browser-local keys set via `src/components/GeneralSettings.tsx`. See `src/lib/supabase.ts` and `vite.config.ts`.
- The local fallback is per browser origin and profile, including the Android WebView’s profile. Configuring one browser through General Settings does not configure a separate TV browser. Settings synchronization requires both clients to connect to the same Supabase project via `src/lib/supabase.ts`.
- The configured anon key is a browser-exposed value. Vite embeds public configuration, and the runtime fallback uses localStorage. The repository ignores environment files and the Android local signing directory under `.gitignore`. SDK discovery for the native build uses `ANDROID_HOME` or `ANDROID_SDK_ROOT` in `scripts/build-tv-apk.ps1`.

## Webhooks & Callbacks

**Incoming**

- No HTTP webhook or API callback handler is implemented by the static entry point in `src/main.tsx`. `src/pages/ScreenPage.tsx` receives Supabase Realtime notifications plus local `storage`, `CustomEvent` and `BroadcastChannel` signals. `src/components/SignagePreview.tsx` registers IFrame Player callbacks.
- The native launcher and reboot flow receive Android intents through `tv-app/src/main/AndroidManifest.xml` and `tv-app/src/main/java/com/chaychaupal/signagetv/BootReceiver.java`.

**Outgoing**

- No outbound HTTP webhook sender is defined by the current outbound paths in `src/lib/db.ts`, `src/lib/supabase.ts` and `src/components/SignagePreview.tsx`. Requests are client-initiated Supabase, media downloads and embedded-player traffic.

---

*Integration audit: 2026-12-13*
