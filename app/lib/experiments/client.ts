"use client";

import { useSyncExternalStore } from "react";
import { assign, EXPERIMENTS, type EventName, type ExperimentKey } from "./index";

const STORAGE_KEY = "rankra_vid";
let cached: string | null = null;

export function getVisitorId(): string {
  if (cached) return cached;
  let id: string | null = null;
  try {
    id = localStorage.getItem(STORAGE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(STORAGE_KEY, id);
    }
  } catch {
    // Storage blocked: keep one id for this page view only.
  }
  cached = id ?? crypto.randomUUID();
  return cached;
}

const subscribe = () => () => {};

/** The visitor's variant, or null on the server and during hydration. */
export function useVariant(key: ExperimentKey): string | null {
  return useSyncExternalStore(
    subscribe,
    () => assign(EXPERIMENTS[key], getVisitorId()),
    () => null,
  );
}

export function track(key: ExperimentKey, variant: string, event: EventName, meta?: Record<string, string | number>) {
  const body = JSON.stringify({ experiment: key, variant, event, visitorId: getVisitorId(), meta });
  try {
    if (navigator.sendBeacon?.("/api/exp", new Blob([body], { type: "application/json" }))) return;
  } catch {
    // fall through to fetch
  }
  void fetch("/api/exp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}
