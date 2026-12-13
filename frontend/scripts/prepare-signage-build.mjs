import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const buildDir = path.resolve(root, "../dist");
const assetsDir = path.join(buildDir, "assets");
const screenDir = path.join(buildDir, "screen");
const apiDir = path.join(buildDir, "api");
const backendDir = path.join(buildDir, "signage-backend");

await mkdir(screenDir, { recursive: true });
await mkdir(apiDir, { recursive: true });
await cp(path.join(root, 'src/assets/chaupal-tv-icon.png'), path.join(buildDir, 'favicon.png'));

// Web-root API entry point. It resolves the private backend directory
// next to the web root (signage-backend) at runtime.
await writeFile(
  path.join(apiDir, "index.php"),
  [
    "<?php",
    "declare(strict_types=1);",
    "",
    "$backend = getenv('SIGNAGE_BACKEND_DIR') ?: dirname(__DIR__) . '/signage-backend';",
    "if (!is_file($backend . '/src/api.php')) {",
    "    $backend = dirname(__DIR__, 2) . '/signage-backend';",
    "}",
    "if (!is_file($backend . '/src/api.php')) {",
    "    http_response_code(503);",
    "    header('Content-Type: application/json');",
    "    echo '{\"error\":\"Signage backend is not configured.\"}';",
    "    exit;",
    "}",
    "require $backend . '/src/api.php';",
    "",
  ].join("\n")
);

// Bundle the private backend inside dist so a plain git deploy of dist/
// carries everything the API needs. The .env file is copied as-is from
// backend/.env (it is tracked in git per project setup). Uploaded media
// in backend/storage/ is copied too, otherwise the live DB records point
// to files that do not exist on the server (404 on action=file).
const repoRoot = path.resolve(root, "..");
await cp(path.join(repoRoot, "backend/src"), path.join(backendDir, "src"), { recursive: true });
await cp(path.join(repoRoot, "backend/database"), path.join(backendDir, "database"), { recursive: true });
await mkdir(path.join(backendDir, "storage"), { recursive: true });
try {
  await cp(path.join(repoRoot, "backend/storage"), path.join(backendDir, "storage"), { recursive: true });
} catch {
  // No local uploads yet: keep an empty storage dir with a placeholder.
  await writeFile(path.join(backendDir, "storage/.gitkeep"), "");
}
try {
  const envContent = await readFile(path.join(repoRoot, "backend/.env"), "utf8");
  await writeFile(path.join(backendDir, ".env"), envContent);
} catch {
  // Local dev without a .env file: the server .env.example is the template.
  const example = await readFile(path.join(repoRoot, "backend/.env.example"), "utf8").catch(() => "");
  if (example) await writeFile(path.join(backendDir, ".env.example"), example);
}

const indexHtml = await buildLegacyFirstIndexHtml("./assets/");
await writeFile(path.join(buildDir, "index.html"), indexHtml);
await writeFile(
  path.join(screenDir, "index.html"),
  await buildLegacyFirstIndexHtml("../assets/")
);

await writeFile(
  path.join(buildDir, ".htaccess"),
  [
    "Options -MultiViews",
    "<IfModule mod_headers.c>",
    "  <FilesMatch \"^(index\\.html)?$\">",
    "    Header set Cache-Control \"no-store, no-cache, must-revalidate, max-age=0\"",
    "    Header set Pragma \"no-cache\"",
    "    Header set Expires \"0\"",
    "  </FilesMatch>",
    "</IfModule>",
    "RewriteEngine On",
    // Protect the bundled private backend: only api/index.php is public.
    "RewriteRule ^signage-backend/(.*)$ - [F,L]",
    "RewriteCond %{REQUEST_FILENAME} !-f",
    "RewriteCond %{REQUEST_FILENAME} !-d",
    "RewriteRule ^ index.html [L]",
    "",
  ].join("\n")
);

console.log("Prepared dist for / and /screen with legacy-compatible player scripts.");

async function buildLegacyFirstIndexHtml(assetPrefix) {
  const files = await readdir(assetsDir);
  const cssFile = files.find((file) => file.startsWith("index-") && file.endsWith(".css"));
  const legacyPolyfillFile = files.find((file) => file.startsWith("polyfills-legacy-") && file.endsWith(".js"));
  const legacyEntryFile = files.find((file) => file.startsWith("index-legacy-") && file.endsWith(".js"));

  if (!cssFile || !legacyPolyfillFile || !legacyEntryFile) {
    return readFile(path.join(buildDir, "index.html"), "utf8");
  }

  return [
    "<!doctype html>",
    '<html lang="en">',
    "  <head>",
    '    <meta charset="UTF-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '    <link rel="preconnect" href="https://fonts.googleapis.com" />',
    '    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
    '    <link href="https://fonts.googleapis.com/css2?family=Archivo:ital,wght@0,100..900;1,100..900&display=swap" rel="stylesheet" />',
    '    <link rel="icon" type="image/png" href="/favicon.png">',
    '    <link rel="apple-touch-icon" href="/favicon.png">',
    "    <title>Chay Signage TV</title>",
    `    <link rel="stylesheet" href="${assetPrefix}${cssFile}">`,
    "  </head>",
    "  <body>",
    '    <div id="root"></div>',
    `    <script src="${assetPrefix}${legacyPolyfillFile}"></script>`,
    `    <script>System.import("${assetPrefix}${legacyEntryFile}");</script>`,
    "  </body>",
    "</html>",
    "",
  ].join("\n");
}
