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

Open `http://localhost:5173/` for admin and `http://localhost:5173/screen/` for TV playback. Vite proxies `/api` to PHP. Set `SIGNAGE_DEV_API` to override the development API address.

## Shared hosting

1. Use PHP 8.1+ with PDO MySQL and Fileinfo, and MySQL 5.7+ or a compatible MariaDB release. Create the database and import `backend/database/schema.sql`.
2. Copy `backend/src/` and the filled-in `.env` to a private directory named `signage-backend` next to the web root. Keep the environment file and uploads in that private directory or set `UPLOAD_DIR` to another private writable path. Keep `SESSION_SECURE=1` for HTTPS.
3. When preparing a web release, run `npm --prefix frontend run build` and upload the contents of `dist/` to the web root.
4. Upload `backend/public/api/index.php` to the web root at `api/index.php`. The entry point resolves the adjacent private `signage-backend` directory. For a different layout, configure `SIGNAGE_BACKEND_DIR` to the private backend path.
5. Set server upload limits to suit the media you want to publish. The API accepts JPG, PNG, WebP, GIF, MP4, WebM and MOV media up to 100 MB. Fallback images support JPG, PNG or WebP up to 5 MB.

The schema is additive. Existing content in a previous provider or browser cache requires a separate import. The admin publishes the fallback asset and configuration. The Flutter player caches verified fallback images and reports playback to the admin.

