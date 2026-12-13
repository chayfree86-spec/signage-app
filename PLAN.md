# Chay Signage TV Admin and Playback Plan

Status: Admin, PHP/MySQL API, and web playback implemented locally. The native Android fallback and provider feasibility remain separate work. The GSD codebase map under `.planning/codebase/` describes the earlier source layout. The website menu connection is deferred until its API or MCP is supplied.

## Goal

Use the admin panel to choose when one portrait TV plays full-screen shop media, a full-screen stream, or a two-part layout with the stream above the shop media. Provide an offline image for server outages. Keep admin and player copy in English.

## Playback modes

| Mode | TV behavior | Admin controls |
| --- | --- | --- |
| Full Screen — Shop Media | Use the full portrait canvas for one image, a looping video, or a playlist. | Upload, preview, reorder, set duration and fit, then publish. |
| Full Screen — Live Stream | Give an approved stream the entire portrait canvas and preserve its source aspect ratio. | Select the stream, preview its fit, and set audio. |
| Split Screen — Live Stream + Shop Media | Play the stream in the upper region and rotate shop images or videos in the lower region at the same time. | Choose a stream and a shop asset or playlist, preview the split, and select one audio source. Default to stream audio and muted shop videos. |
| Offline fallback | Show a full-screen image that the APK can render from local storage. | Upload, preview, publish, and replace the fallback image. Show separate cloud-published and device-downloaded states where confirmed. |

## Admin layout control and schedule

- Add `Screen Layout` to the admin. Provide `Full Screen` with a choice of `Shop Media` or `Live Stream`, and `Split Screen` with separate stream and shop-media selectors. Show a portrait preview before publishing.
- `Apply Now` publishes the selected layout to the TV as a manual override. Show the currently applied layout and source after the player confirms the change. Provide `Resume Schedule` to clear the override and apply the schedule for the current time.
- `Schedule Layout` saves the layout and its media sources for a start and end time in `Asia/Kolkata`. Show the next upcoming switch in the admin. For example, run shop media in full screen by default, switch to split screen for a live event, and return to the default when the event slot ends.
- In normal playback, resolve the manual override first, then the current scheduled slot, then the published default layout. Reuse the current scheduling path so the admin and player agree. Validate incomplete and overlapping slots before publication and allow a slot to span midnight. Evaluate the schedule again after a restart or reconnection.
- A stream failure temporarily shows the shop playlist in full screen. A confirmed signage server outage displays the offline image. Once playback is ready, resolve the published layout for the current time.

## Two-part portrait layout

- Use a vertical stack across the full width of the TV. Give a standard 16:9 stream a full-width 16:9 upper region by default and give the rest of the screen to shop media. Fit streams of other aspect ratios inside the upper region without clipping.
- Allow a single shop image, a looping shop video, or a rotating shop playlist in the lower region. Use the existing fit settings so staff can choose how an asset fills that region.
- Keep both regions playing independently. Rotating or changing shop media must preserve the active stream and its playback position. Apply the same region sizing in the admin preview and the TV player.
- Use the full screen for the shop playlist if only the stream fails. Use the full screen for the offline fallback image when the signage server becomes unreachable.

## Source support

- **Shop-owned or licensed live feeds.** Accept a compatible HTTPS HLS playback URL as the first direct stream format. Confirm video, audio and origin access in the existing Android WebView and desktop preview before choosing a web player. Evaluate native HLS playback only if WebView compatibility requires it. This is the primary route for simultaneous live playback and shop promotions. [Android HLS support](https://developer.android.com/media/media3/exoplayer/hls)
- **YouTube.** Reuse the official IFrame Player for embeddable videos and live streams. The shop region and QR content must stay outside the entire player rectangle, with the player controls and branding visible. Check autoplay, embed errors and the target TV's WebView. Review public-display and promotional-use terms for the intended content before enabling shop playback. [YouTube IFrame API](https://developers.google.com/youtube/iframe_api_reference) · [YouTube player requirements](https://developers.google.com/youtube/terms/required-minimum-functionality#overlays-and-frames) · [YouTube Terms of Service](https://in.youtube.com/t/terms)
- **Netflix, JioHotstar and other subscription services.** Treat each provider as a separate feasibility check. Confirm public-display authorization, the supported target device and any official launch or integration route. An official app handoff, if supported, gives playback control to that app. The signage layout and concurrent shop media require a provider-authorized integration that explicitly supports composition. Include a manual return to signage after an approved handoff. [Netflix public viewing](https://help.netflix.com/en/node/633853347904100) · [Netflix supported devices](https://help.netflix.com/en/node/14361) · [JioHotstar India terms](https://secure-media.hotstar.com/web-assets/prod/terms-production_IN.html) · [Android app links and intents](https://developer.android.com/training/package-visibility/use-cases)

## Offline behavior

1. Admin uploads a portrait fallback image from Settings, previews it, and publishes it with a version and integrity metadata. Reuse the existing media storage path where suitable. The TV acknowledges the version only after the native APK validates and stores a usable copy.
2. Download updates into a temporary file and promote the new image only after validation. If the download fails, is interrupted, or produces an unreadable image, keep the last verified file. Keep the built-in default available.
3. If the signage page or its configuration server becomes unreachable for a confirmed interval, render the saved image in the native activity, independently of the WebView. Use the bundled default image if a verified custom image is unavailable. The same selection applies on an offline cold start or TV restart.
4. If only the selected external stream fails while signage remains connected, switch to the configured shop playlist. Use the fallback image if that playlist cannot play. Keep these failures separate in admin status.
5. Retry with a capped backoff while the fallback remains visible. Treat the signage page as recovered only after it has loaded a usable configuration and can render. Restore the active published mode automatically. Keep TLS errors within the same safe recovery flow.

Proposed default: a short grace period for transient failures, a full-screen custom fallback after a confirmed outage, and a bundled Chay Chaupal image for devices without a verified custom image. No fallback artwork is part of this planning pass.

## Implementation order and verification

1. **Shop media from admin to TV.** Reuse `frontend/src/components/PlaylistManager.tsx`, `frontend/src/lib/db.ts`, `frontend/src/pages/ScreenPage.tsx` and `frontend/src/components/SignagePreview.tsx`. Make the simulator and fullscreen preview portrait, then publish one image and one video from the admin to a separate player session. Verify order, video completion, fit, QR placement, and reload behavior. Preserve existing settings and playlists.
2. **Native offline display.** Use the fallback configuration from `frontend/src/components/ScreenLayoutControl.tsx` and the published PHP layout endpoint. Add a trusted configuration and readiness path to `MainActivity.java`. Package the default image in the APK and cache the published image in app-private storage. Test a new install opened offline, Wi-Fi loss during playback, server timeout or failure while the network stays up, an interrupted fallback update, an offline restart, and automatic recovery. Confirm that the last verified image remains visible until playback is ready.
3. **Live stream and shop layout.** Add separate stream and shop-media selectors in the existing admin. Use one stream player in the upper region and keep it mounted during shop-media changes. Verify that the lower region shows a single image, looping video, and rotating playlist while the upper stream continues. Check region boundaries, stable audio, rejection of invalid or non-embeddable links, and full-screen shop playback when the stream fails. Check both portrait browser and target Android TV playback.
4. **Provider feasibility.** Verify authorized Netflix, JioHotstar and other requested services on the actual TV model before committing to each integration. Record the available playback mode, sign-in and device requirements, orientation behavior, and whether a return to signage is possible. A provider with only a supported external app is a handoff, with no concurrent signage in that app.
5. **Layout scheduling, publish, and verification.** Keep draft, cloud-published and TV-confirmed states distinct. Verify manual switching between full-screen shop media, full-screen stream, and split screen from a separate admin session. Verify scheduled switches at start and end, an overnight slot, manual override and `Resume Schedule`, and recomputation after reconnect. Check offline fallback and interrupted uploads. Use Vite hot reload for admin changes and reload the web player in the emulator. Build the APK when the native fallback or a verified native provider integration needs testing.

Before execution, verify source and fallback compatibility on the target TV. During implementation, use owned or authorized test media and confirm playback in a separate player session. Production setup and the native APK are tracked separately from local web verification.
