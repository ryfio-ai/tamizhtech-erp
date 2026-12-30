"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (window.location.hostname !== "localhost" && window.location.protocol !== "https:") return;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .catch((err) => {
        if (process.env.NODE_ENV === "development") {
          console.debug("[PWA] Service worker registration skipped/failed:", err);
        }
      });
  }, []);

  return null;
}
