# Chay Signage TV Flutter player

Android-only fullscreen portrait player driven by the signage admin. Flutter renders the layout and shop images. Android video playback uses ExoPlayer through `video_player`. The YouTube tile uses the official embedded player. Playback, layout, scheduling and media selection come from PHP/MySQL.

## Local emulator

Start the PHP API from the repository root and enable `LOCAL_NO_LOGIN=1` in the local backend environment.

```sh
adb reverse tcp:8088 tcp:8088
cd tv-player
flutter run -d emulator-5554 --dart-define=SIGNAGE_SERVER_URL=http://127.0.0.1:8088
```

Use hot reload or hot restart while iterating. The debug manifest allows HTTP on loopback. The hosted player uses HTTPS.

## Hosted build

The default origin is `https://tv.chaychaupal.com`. Build with `SIGNAGE_SERVER_URL` to select a different deployment. Install the same backend schema and API as the admin. Live TV Preview uses the player’s playback reports. Provision a device-scoped random token and configure its SHA-256 digest in backend `TV_DEVICE_TOKEN_HASH`. Pass a private JSON file containing `SIGNAGE_DEVICE_TOKEN` using `--dart-define-from-file` on each build for that TV. Keep the file and the resulting APK private. This credential only grants playback reporting. Use normal Android release signing before distributing.

The player downloads and verifies the admin's fallback image for offline startup, with a built-in standby view available before the first successful download.
