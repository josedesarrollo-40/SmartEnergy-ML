"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import { THEME_KEY } from "@/components/theme/theme-script";

export type ThemePreference = "light" | "dark" | "system";

interface ThemeState {
  /** Preferencia elegida por el usuario. */
  preference: ThemePreference;
  /** Tema efectivo aplicado. */
  resolved: "light" | "dark";
  setPreference: (p: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme debe usarse dentro de <ThemeProvider>");
  return ctx;
}

const CHANGE_EVENT = "smartenergy-theme-change";
const META_COLORS = { light: "#faf8f5", dark: "#15120f" } as const;

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function systemDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function resolve(p: ThemePreference): "light" | "dark" {
  return p === "system" ? (systemDark() ? "dark" : "light") : p;
}

// Aplica la clase y alinea el theme-color (barra de estado del móvil / ventana
// instalada) con la elección manual, que puede diferir del tema del sistema.
function apply(p: ThemePreference) {
  const r = resolve(p);
  document.documentElement.classList.toggle("dark", r === "dark");
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    if (p === "system") {
      const media = m.getAttribute("media") ?? "";
      m.content = media.includes("dark") ? META_COLORS.dark : META_COLORS.light;
    } else {
      m.content = META_COLORS[r];
    }
  });
}

function subscribe(cb: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onSystem = () => {
    if (readPreference() === "system") apply("system");
    cb();
  };
  mq.addEventListener("change", onSystem);
  window.addEventListener(CHANGE_EVENT, cb);
  window.addEventListener("storage", cb); // otras pestañas
  return () => {
    mq.removeEventListener("change", onSystem);
    window.removeEventListener(CHANGE_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const preference = useSyncExternalStore<ThemePreference>(
    subscribe,
    readPreference,
    () => "system",
  );
  const resolved = useSyncExternalStore<"light" | "dark">(
    subscribe,
    () => resolve(readPreference()),
    () => "light",
  );

  const setPreference = useCallback((p: ThemePreference) => {
    try {
      if (p === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, p);
    } catch {
      /* almacenamiento bloqueado: el cambio vale solo para esta sesión */
    }
    apply(p);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  const value = useMemo(
    () => ({ preference, resolved, setPreference }),
    [preference, resolved, setPreference],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
