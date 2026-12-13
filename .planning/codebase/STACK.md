---
last_mapped_commit: 2b649a16270902b790c637452384285d2b9f7742
last_mapped_at: 2026-12-13
---
# Technology Stack

**Analysis Date:** 2026-12-13

## Languages

**Primary**

- TypeScript 5.9.3 and TSX for the admin and TV player. Both views mount from `src/main.tsx`. `tsconfig.json` enables strict checking, `react-jsx`, bundler module resolution and an ES2017 target.
- Java 8 source and bytecode for the platform Android wrapper in `tv-app/src/main/java/com/chaychaupal/signagetv/`. Native resources and the application manifest use Android XML under `tv-app/src/main/`.

**Secondary**

- CSS and Tailwind utilities in `src/styles/global.css` and `src/components/`.
- HTML for the browser mount entry in `index.html`, Node ESM for static build preparation in `scripts/prepare-signage-build.mjs` and `scripts/clean-build.mjs`, and PowerShell for Android packaging in `scripts/build-tv-apk.ps1`.
- Keep copy, keys and comments in English per `AGENTS.md`.

## Runtime

**Environment**

- The web app executes in a browser or Android WebView. `src/main.tsx` selects `ScreenPage` for `/screen`, with optional trailing slash, or `?screen=1`. Other paths mount `AdminPage`. Production is static per `README.md`.
- Vite and the React and legacy plugins specify Node `^20.19.0 || >=22.12.0` in `package-lock.json`. `package.json` declares no separate Node engine or package-manager version.
- Android uses the platform `Activity`, `WebView`, `AudioManager` and broadcast APIs in `tv-app/src/main/java/com/chaychaupal/signagetv/`. The packaging script sets minimum API 23 and target API 36.

**Package Manager**

- npm, with a committed npm lockfile at `package-lock.json` using lockfile version 3. Dependency versions below reflect that lockfile.
- Android packaging resolves the local Android SDK and JDK tools in `scripts/build-tv-apk.ps1`. No Gradle build or Android package manager manifest was detected under `tv-app/`.

## Frameworks

**Core**

- React and React DOM 19.2.4 implement the client UI in `src/main.tsx`, `src/pages/AdminPage.tsx` and `src/pages/ScreenPage.tsx`. Both views share playback rendering through `src/components/SignagePreview.tsx`.
- Tailwind CSS 4.3.0 and `@tailwindcss/postcss` 4.3.0 handle styling via `postcss.config.mjs` and `src/styles/global.css`.
- The Android wrapper uses framework APIs and the installed WebView implementation in `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`.

**Testing**

- No test runner, test script or test configuration detected in `package.json` and the source tree. ESLint 9.39.4 is available via `npm run lint`. `eslint.config.mjs` defines global ignores for generated paths and no additional lint rules.
- `tsconfig.json` defines a no-emit type-checking configuration. The `build` script in `package.json` invokes Vite and the packaging script directly.

**Build and development**

- Vite 8.0.14, `@vitejs/plugin-react` 6.0.2 and `@vitejs/plugin-legacy` 8.0.2 produce static assets from `index.html`. `vite.config.ts` configures relative paths, modern targets Chrome 61 and Safari 11, and a legacy target of Android 5+ and Chrome 49+.
- `npm run build` builds `dist/` and then `scripts/prepare-signage-build.mjs` writes entry HTML for both routes using the legacy polyfill and SystemJS entry when those assets are available. The script also generates `dist/.htaccess`.
- `npm run dev` and `npm run start` serve Vite development and static preview respectively, each bound to `0.0.0.0` in `package.json`. `npm run rebuild` runs `scripts/clean-build.mjs` before the web build.
- `npm run build:tv-apk` calls the Windows-oriented PowerShell script. It selects the latest installed platform and build-tools directory, compiles and links resources with `aapt2`, compiles Java with `javac`, produces DEX with `d8`, packages with the JDK `jar`, aligns with `zipalign`, then signs and verifies with `apksigner`. `keytool` generates a local signing store when needed.

## Key Dependencies

**Application**

| Dependency | Locked version | Usage |
| --- | --- | --- |
| `@supabase/supabase-js` | 2.106.1 | Browser cloud client for settings, playlists, media and Realtime in `src/lib/supabase.ts`, `src/lib/db.ts` and `src/pages/ScreenPage.tsx`. |
| `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | 6.3.1, 10.0.0, 3.2.2 | Drag-and-drop media order in `src/components/PlaylistManager.tsx` and `src/components/MediaUpload.tsx`. |
| `lucide-react` | 1.16.0 | Icons across admin and player UI, including `src/pages/AdminPage.tsx` and `src/components/SignagePreview.tsx`. |
| `qrcode.react` | 4.2.0 | Client-rendered QR SVG in `src/components/SignagePreview.tsx`. |
| `react-youtube` | 10.1.0 | Declared in `package.json`. Playback in `src/components/SignagePreview.tsx` uses an iframe and the YouTube IFrame API directly. |

**Browser infrastructure**

- `src/lib/db.ts` uses native IndexedDB for media metadata and Blob data, localStorage for settings and playlist snapshots, and native Fetch for remote media caching. `src/pages/ScreenPage.tsx` combines network polling, browser events and Supabase Realtime.

## Configuration

**Environment**

- `vite.config.ts` exposes the `VITE_` and `NEXT_PUBLIC_` prefixes. `src/lib/supabase.ts` resolves the optional Supabase URL and browser anon key from build-time configuration or a browser-local fallback. `src/components/GeneralSettings.tsx` provides that local configuration UI.
- `scripts/build-tv-apk.ps1` looks for the Android SDK through `ANDROID_HOME`, then `ANDROID_SDK_ROOT`, then the Windows local application-data SDK path. Android’s TV web URL comes from `tv-app/src/main/res/values/strings.xml`.

**Build configuration**

- Keep the `@` alias aligned across `vite.config.ts` and `tsconfig.json`. `postcss.config.mjs` handles Tailwind and `eslint.config.mjs` controls linting scope.
- The working-tree `tv-app/src/main/AndroidManifest.xml` declares portrait orientation and `android.window.PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY`. The same manifest at `HEAD` declares `sensorLandscape` without that property. The working-tree manifest is the packaging input.

## Platform Requirements

**Development**

- Use Node and npm with `package-lock.json` for web development. The existing APK packaging command requires PowerShell, Windows Android SDK tools, and a JDK providing `javac`, `jar` and `keytool`, as used by `scripts/build-tv-apk.ps1`.
- Validate playback compatibility against the TV's installed WebView and media support. `vite.config.ts` defines build targets, and `MainActivity.java` configures the Android browser runtime.

**Production**

- Deploy the contents of `dist/` to a static host as described in `README.md`. The committed output contains `dist/index.html`, `dist/screen/index.html`, generated assets and Apache routing and HTML-cache rules in `dist/.htaccess`.
- The separate installable TV APK is built to `tv-app/output/chay-signage-tv.apk` by `scripts/build-tv-apk.ps1`. It loads the hosted player in WebView. Native outputs and local signing material are ignored by `.gitignore`.

---

*Stack analysis: 2026-12-13*
