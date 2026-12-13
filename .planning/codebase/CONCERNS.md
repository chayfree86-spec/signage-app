---
last_mapped_commit: 2b649a16270902b790c637452384285d2b9f7742
last_mapped_at: 2026-12-13
---
# Codebase Concerns

**Analysis Date:** 2026-12-13

This is a static review of the working tree. The deployed site, Supabase project, installed APK, target TV, and provider behavior were not independently verified. `README.md` describes deployment, and `PLAN.md` describes intended features and acceptance checks.

## Tech Debt

**Local saves and cloud publication share the same flow**

- Issue — Settings merge with a local snapshot and attempt a full cloud write. Playlist saves migrate media, upsert the playlist collection, and then save locally. A failed cloud publish still returns normally, and the playlist event reports success with a `local-fallback` source.
- Files — `src/lib/db.ts:342`, `src/lib/db.ts:358`, `src/lib/db.ts:1034`, `src/lib/db.ts:1134`, `src/components/PlaylistManager.tsx:515`.
- Impact — The current browser can reflect a change that a separate TV never receives. Concurrent saves can overwrite unrelated settings because the cloud write uses the merged full record. A successful database write cannot establish that a TV rendered the result.
- Fix approach — Expose local save and cloud publish results separately. Publish a stable revision, apply partial settings changes or use optimistic concurrency, and reserve TV confirmation for a readiness acknowledgment tied to that revision.

**Inactive Drive paths remain visible**

- Issue — The Settings UI still contains Drive setup and storage copy. Its setup handlers report that a backend is required, and the Drive settings and playlist sync helpers return failure without making a provider call.
- Files — `src/components/GeneralSettings.tsx:79`, `src/components/GeneralSettings.tsx:339`, `src/lib/db.ts:424`, `src/lib/db.ts:492`, `src/lib/db.ts:829`, `src/lib/db.ts:1165`.
- Impact — Operators and maintainers may expect a secondary shared store. The implemented shared cloud path is Supabase, with browser-local storage available when cloud access fails or is absent.
- Fix approach — Align UI copy and event names with the active storage paths. Keep Drive setup visible only when a corresponding integration is available.

**Media object and database mutations can partially complete**

- Issue — Media upload and deletion operate on Storage objects and database rows in separate requests. Deletion logs a Storage remove error and still attempts to delete the row. A cloud operation can also fall through to a local operation.
- Files — `src/lib/db.ts:538`, `src/lib/db.ts:608`, `src/lib/db.ts:642`, `src/lib/db.ts:1075`.
- Impact — Partial completion can leave orphaned objects or records pointing to unavailable media. Local fallback can obscure which side completed.
- Fix approach — Return operation-specific results and make retries idempotent. Delete objects through a reconciled cleanup path after reference changes commit.

## Known Bugs

**Schedules depend on the player's timezone and assume a same-day time range**

- Symptoms — Identical schedule strings can activate at different instants across clients. A window with a start time later than its end time never satisfies the current conjunction.
- Files — `src/lib/db.ts:1178`, `src/pages/ScreenPage.tsx:165`, `PLAN.md:47`.
- Trigger — Resolve a scheduled playlist on a device outside `Asia/Kolkata`, or configure a window such as 22:00–02:00.
- Workaround — Set the TV timezone to `Asia/Kolkata` and use separate pre- and post-midnight time windows where the scheduling UI permits them. Test the intended date boundaries on the actual player.

**Cloud media reorder can treat rejected updates as success**

- Symptoms — `updatePlaylistOrder` awaits the batch and returns without inspecting the individual Supabase response errors.
- Files — `src/lib/db.ts:718`.
- Trigger — A position update returns an error result while the promise resolves, such as for a rejected database write.
- Workaround — Check persisted order independently. Inspect each result or make the reorder a single atomic database operation before treating it as saved.

## Security Considerations

**Admin and player share browser-side Supabase access**

- Risk — The browser client supports both screen reads and admin writes without an application user session. The repository does not establish the deployed grants, RLS policies, or Storage policies, so the effective separation of read and write privileges requires deployment verification.
- Files — `src/main.tsx`, `src/lib/supabase.ts:26`, `src/lib/supabase.ts:51`, `src/lib/db.ts:389`, `src/lib/db.ts:1134`, `README.md:20`.
- Current mitigation — The client expects an anonymous key. The native WebView disables file and content access and cancels TLS errors.
- Recommendations — Verify least-privilege table and bucket policies before deployment, require authenticated admin mutations, and keep player access limited to published content. Preserve the WebView TLS cancellation behavior. See `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:146`.

## Performance Bottlenecks

**Every screen polls whole collections and starts cache work**

- Problem — A TV polls every 3 seconds alongside realtime and resume triggers. Playlist synchronization selects full playlist and media rows, reads IndexedDB for each playlist item, and starts background caching across all playlists.
- Files — `src/pages/ScreenPage.tsx:95`, `src/pages/ScreenPage.tsx:127`, `src/lib/db.ts:833`, `src/lib/db.ts:913`, `src/lib/db.ts:948`.
- Cause — The screen reload path is shared across triggers and background media downloads are not globally deduplicated or bounded across refreshes. `Promise.race` falls back after 4 seconds without cancelling the outstanding sync.
- Improvement path — Fetch a revision or changed rows before rebuilding the snapshot, serialize or coalesce refreshes, and use a bounded media queue with an in-flight map and active-media priority.

## Fragile Areas

**The screen timeout can bypass normal media-cache reconstruction**

- Files — `src/pages/ScreenPage.tsx:61`, `src/lib/db.ts:833`, `src/lib/db.ts:913`, `src/lib/db.ts:1010`.
- Why fragile — The 4-second branch reads raw playlist JSON directly. It does not rehydrate IndexedDB blobs or regenerate object URLs. A slow synchronization can therefore select remote-only media or stale object URLs during the very period when local media is most useful. The losing sync can still complete later and update storage.
- Safe modification — Resolve cached playlists through one shared rehydration path, fence late results by revision, and retain the last playable state until its replacement is ready.
- Test coverage — Cold reload with an expired object URL, slow metadata fetch, offline recovery, and cache quota failure have no detected automated scenarios.

**Preview framing and YouTube rendering differ from the portrait plan**

- Files — `src/components/SignagePreview.tsx:980`, `src/components/SignagePreview.tsx:1098`, `src/components/SignagePreview.tsx:1114`, `src/components/SignagePreview.tsx:1151`, `tv-app/src/main/AndroidManifest.xml:19`, `PLAN.md:18`, `PLAN.md:28`.
- Why fragile — The working-tree Android manifest requests portrait, while the simulator and simulated fullscreen retain `aspect-video`. The actual screen fills the viewport. The current YouTube iframe disables controls and pointer interaction and renders indicator and progress overlays. Its full-area rendering does not implement the planned independently sized upper region, and the shared QR footer needs separate layout space for that mode.
- Safe modification — Use the same portrait region contract in simulation and screen rendering. Keep provider UI and promotional content in distinct regions, verify actual iframe dimensions, and preserve stream playback when shop media changes.
- Test coverage — Device orientation, aspect preservation, provider errors, and autoplay behavior remain unverified in the target WebView.

## Scaling Limits

**Single shared signage configuration and browser-managed media cache**

- Current capacity — `README.md:3` describes one display. Settings reads select one row, and screen queries pull the shared playlists and media tables without per-device filtering. `src/lib/db.ts:316`, `src/lib/db.ts:398`, `src/lib/db.ts:839`.
- Limit — Additional screens repeat the same queries and hold independent copies of media. Browser quota, media volume, backend row limits, and deployment throughput have no verified capacity figures in this audit. The screen cache loads full blobs and has no explicit per-device size budget or eviction policy. `src/lib/db.ts:913`, `src/lib/db.ts:962`.
- Scaling path — Define a published manifest per screen or group, track download state, scope playlist and media reads to that manifest, and add a quota-aware retention policy for the browser cache.

## Dependencies at Risk

**YouTube iframe compatibility on the target Android System WebView**

- Risk — Playback depends on an external iframe API and remote media policies. Legacy Vite output and permissive media gesture settings do not establish embed availability, playback rights, autoplay, codec, or audio behavior.
- Files — `src/components/SignagePreview.tsx:355`, `src/components/SignagePreview.tsx:980`, `vite.config.ts`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:146`, `PLAN.md:25`.
- Impact — A source can parse in the admin and still fail to play on the TV. An external provider outage is distinct from loss of the signage host.
- Migration plan — Keep YouTube conditional on authorized embeddable content and target-device validation. Evaluate the planned authorized HTTPS HLS route in that same WebView before choosing web or native playback.

## Missing Critical Features

**Native fallback image and readiness handoff**

- Problem — The APK displays a black text status layer, retries main-frame resource errors at a fixed 8-second interval, and hides status in `onPageFinished`. It has no readiness handoff for a usable playlist, separate main-frame HTTP error handler, or versioned app-private image store with a bundled fallback image. The TLS handler cancels the load and shows a status message without directly scheduling a retry.
- Files — `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:31`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:122`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:165`, `tv-app/src/main/res/drawable/`, `src/components/GeneralSettings.tsx`, `PLAN.md:31`.
- Blocks — A fresh offline install or unreachable signage page cannot reliably show the planned custom or bundled image. An already-loaded page with a broken configuration fetch has no native readiness or outage signal.

**Concurrent stream and shop playback with provider-specific validation**

- Problem — `SignagePreview` selects its YouTube branch before shop media and returns a stream standby message if no stream is eligible. The implementation has no independent upper and lower playback regions or proven stream-to-shop failover. HLS, Netflix, JioHotstar, and other provider routes are planning items. The native Activity opens the signage WebView and has no provider handoff path.
- Files — `src/components/SignagePreview.tsx:980`, `src/components/SignagePreview.tsx:1017`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java:58`, `PLAN.md:18`, `PLAN.md:25`.
- Blocks — Operators cannot run the planned simultaneous layout or assume provider availability, composition support, or public-display authorization. An approved external app handoff would move playback outside the signage layout.

## Test Coverage Gaps

**Cross-device publish, scheduling, and interrupted storage operations**

- What's not tested — No tracked test runner or suite covers cloud rejection, stale local snapshots, media and playlist partial failure, schedule boundaries, or publication from admin to a separate screen.
- Files — `package.json`, `src/lib/db.ts`, `src/pages/AdminPage.tsx`, `src/pages/ScreenPage.tsx`, `PLAN.md:43`.
- Risk — Same-browser storage events can give a successful rehearsal while a separate device retains old content. The player can also choose different schedules according to its own timezone.
- Priority — High.

**Deployment and on-device recovery**

- What's not tested — This map has no active deployment, provider, build, or target-device validation. The repository documents manual upload of the static web build and a separate Android package build.
- Files — `README.md:20`, `scripts/prepare-signage-build.mjs`, `scripts/build-tv-apk.ps1`, `tv-app/src/main/java/com/chaychaupal/signagetv/MainActivity.java`, `PLAN.md:44`.
- Risk — A committed build or manifest declaration alone cannot establish what is live, how the installed APK is configured, or whether the target TV recovers from a host failure, reconnects, and resumes playable content.
- Priority — High.

---

*Concerns audit: 2026-12-13*
