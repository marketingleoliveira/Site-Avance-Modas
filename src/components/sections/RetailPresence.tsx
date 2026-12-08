import { createContext, useEffect, useState, type ReactNode } from "react";
import { retailPresenceId } from "@/lib/retail-presence-id";

export const PresenceCount = createContext<number | null>(null);

export function isRetailPresencePath(pathname: string): boolean {
  const path = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  return path === "/" || path === "/varejo" ||
    /^\/varejo\/categoria\/[^/]+$/.test(path) ||
    /^\/produto\/[^/]+-varejo$/.test(path);
}

const ENDPOINT = "/api/public/site-settings/retail-presence/pulse";
const POLL_MS = 25_000;

export function RetailPresence({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) { setCount(null); return; }
    let stopped = false;
    let sequence = 0;
    let timer: number | undefined;
    let current: AbortController | undefined;
    const clear = () => {
      window.clearTimeout(timer);
      current?.abort();
    };
    const refresh = async () => {
      clear();
      const run = ++sequence;
      if (stopped || document.visibilityState !== "visible") {
        if (!stopped) setCount(null);
        return;
      }
      let timeout: number | undefined;
      try {
        const id = await retailPresenceId();
        if (stopped || run !== sequence || document.visibilityState !== "visible") return;
        const controller = new AbortController();
        current = controller;
        timeout = window.setTimeout(() => controller.abort(), 5000);
        const response = await fetch(ENDPOINT, {
          method: "POST", cache: "no-store", credentials: "omit",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("presence_unavailable");
        const value = await response.json();
        if (!Number.isSafeInteger(value.active) || value.active < 0 || value.windowSeconds !== 90) {
          throw new Error("presence_invalid");
        }
        if (!stopped && run === sequence) setCount(value.active);
      } catch {
        if (!stopped && run === sequence) setCount(null);
      } finally {
        window.clearTimeout(timeout);
        if (!stopped && run === sequence && document.visibilityState === "visible") {
          timer = window.setTimeout(refresh, POLL_MS);
        }
      }
    };
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      stopped = true;
      ++sequence;
      clear();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [enabled]);

  return <PresenceCount.Provider value={enabled ? count : null}>{children}</PresenceCount.Provider>;
}

