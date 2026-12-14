import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./styles/global.css";

const AdminPage = lazy(() => import("./pages/AdminPage"));
const ScreenPage = lazy(() => import("./pages/ScreenPage"));

function PageFallback() {
  return (
    <div className="min-h-[100dvh] bg-black flex items-center justify-center">
      <div className="h-8 w-8 rounded-full border-2 border-yellow-500 border-t-transparent animate-spin" />
    </div>
  );
}

function App() {
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  const searchParams = new URLSearchParams(window.location.search);

  if (pathname === "/screen" || searchParams.get("screen") === "1") {
    return (
      <Suspense fallback={<PageFallback />}>
        <ScreenPage />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<PageFallback />}>
      <AdminPage />
    </Suspense>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
