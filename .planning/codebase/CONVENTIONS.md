---
last_mapped_commit: 2b649a16270902b790c637452384285d2b9f7742
last_mapped_at: 2026-12-13
---
# Coding Conventions

**Analysis Date:** 2026-12-13

## Naming Patterns

**Files:**

- Use PascalCase for React page and component files, as in `src/pages/ScreenPage.tsx` and `src/components/PlaylistManager.tsx`. Shared non-component modules have short lowercase names such as `src/lib/db.ts` and `src/lib/supabase.ts`.
- Match Java class names to file names under `tv-app/src/main/java/com/chaychaupal/signagetv/`. Use lowercase underscore-separated Android resource names, as in `tv-app/src/main/res/drawable/tv_banner.xml` and `tv-app/src/main/res/values/strings.xml`.
- Use kebab-case script names, as in `scripts/prepare-signage-build.mjs` and `scripts/build-tv-apk.ps1`.

**Functions:**

- Use PascalCase for React components and camelCase for ordinary functions. Prefix UI handlers with `handle` and derive persistence names from their operation, such as `fetchSettings`, `updateSettings`, and `savePlaylists` in `src/lib/db.ts`.
- Keep supporting components beside their owner when they are specific to that control, as with `SortablePlaylistMediaCard` in `src/components/PlaylistManager.tsx`.

**Variables:**

- Use camelCase for local names, descriptive `is` and `has` prefixes for booleans, `Ref` suffixes for refs, and upper snake case for module constants, as in `src/pages/ScreenPage.tsx` and `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`.
- Keep snake_case fields on existing records and serialized settings, such as `schedule_start_time`, `youtube_enabled`, and `slide_duration` in `src/lib/db.ts`. These names are shared with persisted browser data and database rows.

**Types:**

- Name interfaces in PascalCase. Use component-specific `*Props` interfaces and keep shared domain models in `src/lib/db.ts`. Derive a field's union from the shared interface where practical, as with `MediaItem['type']`.

## Code Style

**Formatting:**

- No standalone formatting tool or configuration was detected in `package.json` or the repository root. Match surrounding formatting. React feature modules generally use two spaces, semicolons, and single quotes, while entry and build configuration files generally use double quotes. See `src/components/GeneralSettings.tsx`, `src/main.tsx`, and `vite.config.ts`.
- Use four-space indentation in the Java wrapper, following `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`.
- Use Tailwind utilities in JSX and keep shared theme variables, reusable styles, and animations in `src/styles/global.css`. Tailwind is wired through `postcss.config.mjs`.
- Write UI text, source comments, logs, code, and assets in English as required by `AGENTS.md`.

**Linting:**

- `eslint.config.mjs` defines global ignores for `dist`, `build`, `node_modules`, and `*.tsbuildinfo`. It supplies no TS/TSX matching config, parser, or React rules. `package.json` invokes plain `eslint` for `npm run lint`.
- Follow the strict, no-emit TypeScript checks in `tsconfig.json`. Use `./node_modules/.bin/tsc --noEmit --pretty false` to check app TypeScript independently of ESLint.

## Import Organization

**Order:**

1. Start with React and browser renderer imports.
2. Follow with third-party UI and utility imports, such as `lucide-react`, `@dnd-kit/*`, or `qrcode.react`.
3. Follow with application imports and sibling helpers. `src/components/SignagePreview.tsx` and `src/components/PlaylistManager.tsx` demonstrate this order. The root stylesheet enters through `src/main.tsx`.

**Path Aliases:**

- Use `@/` for cross-directory app imports, as configured in `tsconfig.json` and `vite.config.ts`. Relative imports are common for adjacent modules, including `src/lib/db.ts` importing `./supabase` and `src/components/SignagePreview.tsx` importing sibling parsers.

## Error Handling

**Patterns:**

- Keep recoverable persistence fallbacks in `src/lib/db.ts`. Local snapshots and cached playlist/media data support operation when sync fails. Check whether the API throws or returns a fallback before wiring UI status.
- Guard overlapping screen refreshes with a ref and reset it in `finally`, following `loadSignageData` in `src/pages/ScreenPage.tsx`. Admin loading state also resets in `finally` in `src/pages/AdminPage.tsx`.
- Preserve compatibility parsing for older persisted data. `parseMultipleQrTexts` in `src/components/QRCodeControl.tsx` falls back from JSON to older text formats.
- In the Android shell, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java` shows a status overlay and schedules retry for main-frame loading errors. SSL errors are canceled.

## Logging

**Framework:** Built-in `console` in TypeScript and Node build scripts.

**Patterns:**

- Log a contextual message and the error object where recovery happens. Use `console.warn` for fallback cases and `console.error` for failed operations, following `src/lib/db.ts` and `src/components/SignagePreview.tsx`.
- `scripts/prepare-signage-build.mjs` logs a build completion message. `MainActivity.java` surfaces WebView connection state through the status view and retry handling.

## Comments

**When to Comment:**

- Document timing, cache compatibility, and browser or WebView assumptions that affect behavior. See playback resume in `src/components/SignagePreview.tsx`, scheduler write throttling in `src/lib/db.ts`, and cleanup in `src/pages/ScreenPage.tsx`.

**JSDoc/TSDoc:** No consistent convention detected. Existing module examples use inline comments and TypeScript signatures in `src/lib/db.ts` and `src/components/YouTubeControl.tsx`.

## Function Design

**Size:** Keep parsing and persistence operations callable separately from UI rendering, following `src/components/QRCodeControl.tsx` and `src/lib/db.ts`. Split additional control-specific UI into local components where it has its own props or behavior, as in `src/components/PlaylistManager.tsx`.

**Parameters:** Destructure named component props and place defaults in the parameter list when applicable, as in `src/components/YouTubeControl.tsx`. Use `Partial<SignageSettings>` for settings writes in `src/lib/db.ts`.

**Return Values:** Return explicit typed promises for shared async APIs. `src/lib/db.ts` provides examples for saved records (`updateSettings`), list reads (`fetchPlaylists`), and side effects (`deleteMediaItem`). Use a nullable type where there can be no result, as in `resolveActivePlaylist`.

## Module Design

**Exports:** Use default exports for primary React pages or controls. Use named exports for reusable helpers or associated types, such as `getYouTubeId` in `src/components/YouTubeControl.tsx` and `getQrItemValue` in `src/components/QRCodeControl.tsx`.

**Barrel Files:** Not detected. Import `src/lib/db.ts`, `src/lib/supabase.ts`, and component modules directly.

---

*Convention analysis: 2026-12-13*
