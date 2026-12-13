---
last_mapped_commit: 2b649a16270902b790c637452384285d2b9f7742
last_mapped_at: 2026-12-13
---
# Codebase Structure

**Analysis Date:** 2026-12-13

## Directory Layout

```text
signage-app/
├── index.html                  # Web development and Vite HTML entry
├── src/
│   ├── main.tsx                # React root and route selection
│   ├── pages/                  # Admin and TV screen coordination
│   ├── components/             # Admin controls and shared player
│   ├── lib/                    # Data contracts, persistence and Supabase config
│   ├── styles/                 # Global CSS and playback styles
│   └── vite-env.d.ts           # Vite ambient types
├── scripts/                    # Static web and native packaging tools
├── dist/
│   ├── index.html              # Generated root web entry
│   ├── screen/index.html       # Generated TV web entry
│   ├── assets/                 # Hashed bundles, styles and polyfills
│   └── .htaccess               # Apache rewrite and cache headers
├── tv-app/src/main/
│   ├── AndroidManifest.xml      # Native app and TV launcher declarations
│   ├── java/com/chaychaupal/signagetv/
│   │   ├── MainActivity.java    # Fullscreen host for the web player
│   │   └── BootReceiver.java    # Launch activity on configured broadcasts
│   └── res/
│       ├── drawable/            # Launcher icon and TV banner
│       └── values/              # App theme, strings and screen URL
├── .planning/codebase/          # GSD repository maps
├── README.md                   # Usage and deployment entry points
└── PLAN.md                      # Product planning draft in the working tree
```

## Directory Purposes

- **`src/pages/`** — `AdminPage.tsx` coordinates control tabs and the simulator, and `ScreenPage.tsx` coordinates refresh, schedule resolution and TV playback.
- **`src/components/`** — `PlaylistManager.tsx` provides the admin media and playlist UI. `YouTubeControl.tsx`, `QRCodeControl.tsx` and `GeneralSettings.tsx` edit settings. `SignagePreview.tsx` renders playback on both surfaces. `MediaUpload.tsx` defines a separate upload/list component; use `PlaylistManager.tsx` to follow the rendered admin upload path.
- **`src/lib/`** — `db.ts` contains browser persistence, cloud synchronization and domain types. `supabase.ts` handles client configuration and construction.
- **`src/styles/`** — `global.css` is loaded by `src/main.tsx`. It holds Tailwind and global rules including playback animations.
- **`scripts/`** — `prepare-signage-build.mjs` generates static route HTML and Apache configuration on top of Vite output. `clean-build.mjs` removes root `dist`, `output` and `signage-app-build` directories. `build-tv-apk.ps1` assembles the native APK with Android SDK tools.
- **`tv-app/src/main/`** — `AndroidManifest.xml` declares activity, receiver, permissions and device features. Java classes sit under `java/com/chaychaupal/signagetv/`. Resources sit under `res/`.

## Key File Locations

**Entry Points**

- `index.html` and `src/main.tsx` — Web shell, React mount and `/screen`, `/screen/` or `?screen=1` route selection.
- `src/pages/AdminPage.tsx` and `src/pages/ScreenPage.tsx` — Admin and player page state.
- `tv-app/src/main/AndroidManifest.xml` and `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java` — Native launch and hosted WebView.
- `tv-app/src/main/java/com/chaychaupal/signagetv/BootReceiver.java` — Receiver-to-activity launch.

**Configuration**

- `package.json` and `package-lock.json` — npm scripts and dependencies.
- `vite.config.ts` and `tsconfig.json` — `@` alias to `src`, compiler configuration, relative asset base and Vite legacy build targets.
- `postcss.config.mjs` and `src/styles/global.css` — CSS processing and web global styles.
- `eslint.config.mjs` — ESLint configuration.
- `src/lib/supabase.ts` and `src/components/GeneralSettings.tsx` — Browser cloud configuration and Settings UI.
- `tv-app/src/main/res/values/strings.xml` and `tv-app/src/main/res/values/styles.xml` — Hosted screen URL, native labels and app theme.
- `tv-app/src/main/AndroidManifest.xml` and `scripts/build-tv-apk.ps1` — Portrait request in the working manifest and Windows-oriented SDK packaging with Java compilation, DEX conversion, alignment, signing and verification.

**Core Logic**

- `src/lib/db.ts` — Settings, media blobs and metadata, playlist persistence, cloud synchronization and schedule selection.
- `src/components/SignagePreview.tsx` — Images, videos, YouTube IFrame integration, playback transitions, QR and standby rendering.
- `src/components/PlaylistManager.tsx` — Playlist editing, item properties, upload and drag/drop reordering.
- `src/components/YouTubeControl.tsx` and `src/components/QRCodeControl.tsx` — Settings editors and parsing helpers used by the player.
- `scripts/prepare-signage-build.mjs` — Legacy-first HTML and nested player entry. Change deploy entry generation here.

**Testing**

- Automated test directories and test scripts were not detected in `src/`, `tv-app/src/` or `package.json`.
- `README.md` and `package.json` list `npm run dev`, `npm run start` and `npm run lint`. The web routes and native entry above are the entry points for manual verification. `PLAN.md` contains intended verification for future features.

## Naming Conventions

- Use PascalCase for React page and component files as in `src/pages/ScreenPage.tsx` and `src/components/SignagePreview.tsx`.
- Follow lowercase support-module names in `src/lib/db.ts`, `src/lib/supabase.ts` and `src/styles/global.css`.
- Use kebab-case build script names as in `scripts/prepare-signage-build.mjs` and `scripts/build-tv-apk.ps1`.
- Use Java class names for Java files and snake_case for Android drawable resource names as in `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java` and `tv-app/src/main/res/drawable/tv_banner.xml`.
- Keep project code, assets and UI text in English per `AGENTS.md`.

## Where to Add New Code

| Change | Placement |
|---|---|
| Add an admin control | Add the component in `src/components/` and wire it through `src/pages/AdminPage.tsx`. Model settings controls on `src/components/GeneralSettings.tsx` and update `src/lib/db.ts` for settings fields or persistence. |
| Change uploaded-media or playlist behavior | Update `src/components/PlaylistManager.tsx` and preserve the cloud and local paths in `src/lib/db.ts`. |
| Change active playlist selection or refresh | Use `resolveActivePlaylist` in `src/lib/db.ts` for schedule policy. Place TV-specific triggers in `src/pages/ScreenPage.tsx`. |
| Change player mode, layout, QR placement or transitions | Use `src/components/SignagePreview.tsx` for shared behavior and `src/styles/global.css` for global styles. Verify the simulator and the `/screen/` route. |
| Change Android kiosk, startup or connection UI | Use `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java` and `tv-app/src/main/AndroidManifest.xml`. Place packaged resources under `tv-app/src/main/res/`. |
| Change static deployment | Edit `vite.config.ts` or `scripts/prepare-signage-build.mjs`. The build regenerates HTML, hashed assets and `.htaccess` under `dist/`. |
| Change APK packaging | Follow the SDK steps in `scripts/build-tv-apk.ps1`. The installable package is documented at `tv-app/output/chay-signage-tv.apk`. |

For shared browser utilities, extend `src/lib/db.ts` for persistence and domain behavior or `src/lib/supabase.ts` for client configuration. No separate utilities directory or established automated test placement was detected in `src/` and `tv-app/src/`.

## Special Directories

| Directory | Purpose | Generated | Git tracking |
|---|---|---|---|
| `dist/` | Static deployable app with root and screen routes (`vite.config.ts`, `scripts/prepare-signage-build.mjs`) | Yes | Tracked |
| `node_modules/` | Installed npm packages (`package-lock.json`) | Yes | Ignored by `.gitignore` |
| `tv-app/build/` | Native packaging intermediates (`scripts/build-tv-apk.ps1`) | Yes | Ignored by `.gitignore` |
| `tv-app/output/` | Installable native package (`scripts/build-tv-apk.ps1`, `README.md`) | Yes | Ignored by `.gitignore` |
| `.planning/codebase/` | GSD repository reference docs, including this map | Written by mapping workflow | Workspace artifacts |

---

*Structure analysis: 2026-12-13*
