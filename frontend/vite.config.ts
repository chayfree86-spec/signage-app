import react from "@vitejs/plugin-react";
import legacy from "@vitejs/plugin-legacy";
import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    legacy({
      targets: ["Android >= 5", "Chrome >= 49"],
      modernPolyfills: true,
      renderLegacyChunks: true,
    }),
  ],
  server: {
    proxy: {
      "/api": {
        target: process.env.SIGNAGE_DEV_API || "https://tv.chaychaupal.com",
        changeOrigin: true,
        cookieDomainRewrite: "",
        configure(proxy) {
          proxy.on("proxyRes", response => {
            // Only the local HTTP proxy removes Secure; live HTTPS cookies stay unchanged.
            const cookies = response.headers["set-cookie"];
            if (cookies) response.headers["set-cookie"] = cookies.map(cookie => cookie.replace(/;\s*Secure\b/gi, ""));
          });
        },
      },
    },
  },
  publicDir: false,
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: ["chrome61", "safari11"],
  },
});
