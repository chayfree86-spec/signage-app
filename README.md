# Chay Signage TV

A portrait signage controller for one TV.

| Directory | Purpose |
| --- | --- |
| `frontend/` | React/Vite admin, portrait preview and web player |
| `backend/` | PHP API, MySQL schema and server environment example |
| `tv-player/` | Native Flutter Android and Android TV player |
| `dist/` | Generated static web deployment |
| `.planning/codebase/` | GSD codebase map of the original implementation |

## Local development

1. Create a local MySQL database and import `backend/database/schema.sql`.
2. Run the auto-migration: `php backend/database/migrate.php`. It creates the relational tables (autoincrement `id` + `public_id` for frontend string ids) and imports any legacy JSON state from `signage_state` into them. Re-running is safe.
3. Copy `backend/.env.example` to `backend/.env`. Set the database connection, admin email and a password hash created with PHP `password_hash`. Set `SESSION_SECURE=0` for localhost HTTP. Set `LOCAL_NO_LOGIN=1` to open the admin directly through the loopback-only PHP development server.
4. Run the API and frontend in separate terminals from the repository root.

```sh
php -d upload_max_filesize=100M -d post_max_size=110M -d memory_limit=256M -S 127.0.0.1:8088 -t backend/public
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open `http://localhost:5173/` for admin and `http://localhost:5173/screen/` for TV playback. By default, Vite proxies `/api` to `https://tv.chaychaupal.com`, including login and media. Local frontend saves and deletes affect the live database. Production cookie settings remain unchanged; the local HTTP proxy removes the Secure cookie attribute only on its responses.

For isolated local database checks, start PHP with local DB credentials in a separate environment file (`SIGNAGE_ENV_FILE=/absolute/path/to/local.env`) and run `SIGNAGE_DEV_API=http://127.0.0.1:8088 npm --prefix frontend run dev`. Restart Vite when changing API targets. Never change the production environment file to select a test database.

## YouTube controls

YouTube stream cards use 16:9 thumbnails with a separate action row and labeled URL field. Loop and mute remain compact toggles; Add Stream Slot is the single add action in the editor toolbar. Playback and saving behavior are unchanged.

## Playlist manager

Playlist thumbnails use the TV's portrait 9:16 ratio. Active/inactive indicators use green/red; Live is shown only for a playlist confirmed playing by a fresh TV report matching the published layout revision. Refresh is an icon in the title row.

## App branding

The merged Chaupal TV icon is used by the admin header, login, web standby, browser favicon, Apple touch icon, Android launcher, TV banner, splash and Flutter standby. The frontend master asset is `frontend/src/assets/chaupal-tv-icon.png`; matching native assets live in `tv-player/assets/` and Android resources. Android branding changes require rebuilding and installing the APK.

## Live TV preview

Open TV Screen opens `/?tv-preview=1` in a new tab, behind the admin login. It mirrors the same TV playback reports as the inline Live TV Preview, fitted to the page in portrait format. It does not start a second TV player or overwrite playback reports. `/screen/` remains the independent web player.

Previous, Play/Pause and Next appear below each preview region. Navigation requires a connected player reporting `trackId`, `previous`, `next` and `navigationId`; older APKs must be rebuilt and installed before navigation becomes available. Commands are stored by the backend and confirmed by TV reports.

Run `node frontend/scripts/playback-controls.test.mjs` for navigation expiry and swapped-window pause checks.

## Shared hosting

1. Use PHP 8.1+ with PDO MySQL and Fileinfo, and MySQL 5.7+ or a compatible MariaDB release. Create the database and import `backend/database/schema.sql`.
2. Copy `backend/src/`, `backend/database/`, and the filled-in `.env` to a private directory named `signage-backend` next to the web root. Keep the environment file and uploads in that private directory or set `UPLOAD_DIR` to another private writable path. Keep `SESSION_SECURE=1` for HTTPS.
3. When preparing a web release, run `npm --prefix frontend run build` and upload the contents of `dist/` to the web root.
4. Upload `backend/public/api/index.php` to the web root at `api/index.php`. The entry point resolves the adjacent private `signage-backend` directory. For a different layout, configure `SIGNAGE_BACKEND_DIR` to the private backend path.
5. Set server upload limits to suit the media you want to publish. The API accepts JPG, PNG, WebP, GIF, MP4, WebM and MOV media up to 100 MB. Fallback images support JPG, PNG or WebP up to 5 MB.

The schema is additive. Existing content in a previous provider or browser cache requires a separate import. The admin publishes the fallback asset and configuration. The Flutter player caches verified fallback images and reports playback to the admin.

### Automatic schema migrations

Run `npm --prefix frontend run build` and commit the resulting `dist/` changes with migrations. A push to `main` starts the GitHub Actions migration check. It waits for the matching bundle on the existing hosting deployment, then runs the bundled migrations against the hosting database. The database account needs permission to create tables, add columns and indexes, and record migrations. Check the workflow and the hosting PHP error log if the host does not confirm success.

Name new files with the next numeric prefix under `backend/database/migrations/`. Use `CREATE TABLE IF NOT EXISTS` with InnoDB and utf8mb4, a single `ALTER TABLE … ADD COLUMN …`, or `CREATE INDEX …` per statement. The runner rejects other SQL before applying pending schema changes. It records completed files and skips columns and indexes already present, including manually applied changes. Do not change migration files that have shipped. The legacy data import remains a separate CLI operation.

