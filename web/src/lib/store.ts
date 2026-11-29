"use client";

import { useSyncExternalStore } from "react";

/** Tiny localStorage-backed store usable with useSyncExternalStore. Data never leaves the device. */
export function createLocalStore<T>(key: string, initial: T, migrate?: (raw: unknown) => T, serverSnapshot: T = initial) {
  let state: T = initial;
  let loaded = false;
  const listeners = new Set<() => void>();

  const load = () => {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = migrate ? migrate(parsed) : { ...initial, ...parsed };
      }
    } catch {
      /* corrupt or unavailable storage: keep defaults */
    }
  };

  const persist = () => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* quota exceeded / private mode */
    }
  };

  const store = {
    get(): T {
      load();
      return state;
    },
    set(next: T | ((prev: T) => T)) {
      load();
      state = typeof next === "function" ? (next as (p: T) => T)(state) : next;
      persist();
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      const onStorage = (e: StorageEvent) => {
        if (e.key === key) {
          loaded = false;
          load();
          listener();
        }
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
  };

  function useStore(): T {
    return useSyncExternalStore(store.subscribe, store.get, () => serverSnapshot);
  }

  return { ...store, useStore };
}
